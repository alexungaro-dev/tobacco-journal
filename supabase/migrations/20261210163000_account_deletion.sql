begin;

-- Keep the marker private and let Auth hard deletion remove it in the same transaction.
create schema tj_private;
revoke all on schema tj_private from public, anon, authenticated;
create table tj_private.account_deletions (
  user_id uuid primary key references auth.users(id) on delete cascade,
  awaiting_storage text[] not null default '{}'
);
revoke all on tj_private.account_deletions from public, anon, authenticated;

create function tj_private.account_lock_key(owner uuid) returns bigint
language sql immutable strict set search_path = '' as $$
  select pg_catalog.hashtextextended('tobacodex-account-deletion:' || owner::text, 0)
$$;
revoke all on function tj_private.account_lock_key(uuid) from public;

create function tj_private.check_account_write(owner uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform pg_catalog.pg_advisory_xact_lock_shared(tj_private.account_lock_key(owner));
  if not exists (select 1 from auth.users u where u.id = owner)
     or exists (select 1 from tj_private.account_deletions d where d.user_id = owner) then
    raise exception using errcode = '42501', message = 'Account writes unavailable';
  end if;
end
$$;
revoke all on function tj_private.check_account_write(uuid) from public;

create function tj_private.guard_account_write() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_table_name = 'profiles' then
    perform tj_private.check_account_write(new.id);
  else
    perform tj_private.check_account_write(new.user_id);
  end if;
  return new;
end
$$;
revoke all on function tj_private.guard_account_write() from public;

do $$
declare relation text;
begin
  foreach relation in array array['profiles', 'pipes', 'tobaccos', 'cigars', 'smoking_sessions', 'smoking_session_receipts', 'media'] loop
    execute format('create trigger tj_guard_account_write before insert or update on public.%I for each row execute function tj_private.guard_account_write()', relation);
  end loop;
end
$$;

create function tj_private.guard_photo_write() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and old.bucket_id = 'journal-photos' then
    perform tj_private.check_account_write((storage.foldername(old.name))[1]::uuid);
  end if;
  if new.bucket_id = 'journal-photos' then
    perform tj_private.check_account_write((storage.foldername(new.name))[1]::uuid);
  end if;
  return new;
end
$$;
revoke all on function tj_private.guard_photo_write() from public;
create trigger tj_guard_photo_write before insert or update on storage.objects
  for each row execute function tj_private.guard_photo_write();

create function public.tj_photo_delete_allowed() returns boolean
language plpgsql security definer set search_path = '' as $$
declare requester uuid := auth.uid();
begin
  if requester is null then return false; end if;
  perform pg_catalog.pg_advisory_xact_lock_shared(tj_private.account_lock_key(requester));
  return exists (select 1 from auth.users where id = requester)
     and not exists (select 1 from tj_private.account_deletions where user_id = requester);
end
$$;
revoke all on function public.tj_photo_delete_allowed() from public, anon, authenticated;
grant execute on function public.tj_photo_delete_allowed() to authenticated;

-- A separate user-initiated delete must not race the worker's Storage batch.
create policy tj_photo_deletion_fence on storage.objects as restrictive for delete
  to authenticated using (bucket_id <> 'journal-photos' or (select public.tj_photo_delete_allowed()));

create function public.tj_begin_account_deletion(target uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  -- Wait for already-started writes to commit before publishing the durable fence.
  perform pg_catalog.pg_advisory_xact_lock(tj_private.account_lock_key(target));
  insert into tj_private.account_deletions(user_id)
  select id from auth.users where id = target on conflict do nothing;
end
$$;

create function public.tj_account_deletion_paths(target uuid) returns text[]
language plpgsql security definer set search_path = '' as $$
declare
  batch text[];
  versioned boolean;
begin
  perform pg_catalog.pg_advisory_xact_lock(tj_private.account_lock_key(target));
  if exists (select 1 from auth.users where id = target)
     and not exists (select 1 from tj_private.account_deletions where user_id = target) then
    raise exception 'Deletion has not started';
  end if;

  -- Conflicting Storage ownership needs operator review. Never delete a second account's objects.
  if exists (
    select 1 from storage.objects o
    where (o.owner_id = target::text and
          (o.bucket_id <> 'journal-photos' or o.name not like target::text || '/%'))
       or (o.bucket_id = 'journal-photos' and o.name like target::text || '/%'
          and o.owner_id is not null and o.owner_id <> target::text)
  ) then
    raise exception 'Conflicting Storage ownership';
  end if;

  if exists (select 1 from pg_catalog.pg_attribute
             where attrelid = 'storage.buckets'::regclass
               and attname = 'versioning_status' and not attisdropped) then
    execute 'select versioning_status::text is distinct from ''DISABLED''
             from storage.buckets where id = ''journal-photos''' into versioned;
    if versioned then raise exception 'Versioned Storage requires operator review'; end if;
  end if;

  select awaiting_storage into batch from tj_private.account_deletions where user_id = target;
  if cardinality(batch) > 0 then return batch; end if;

  -- Flat inventory includes all descendants and objects with no media row.
  batch := array(
    select o.name from storage.objects o
    where o.bucket_id = 'journal-photos' and o.name like target::text || '/%'
    order by o.name limit 100
  );
  if cardinality(batch) > 0 then
    update tj_private.account_deletions set awaiting_storage = batch where user_id = target;
    if not found then raise exception 'Missing deletion marker'; end if;
  end if;
  return batch;
end
$$;

create function public.tj_acknowledge_account_photos(target uuid, batch text[], confirmed text[]) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform pg_catalog.pg_advisory_xact_lock(tj_private.account_lock_key(target));
  if not confirmed <@ batch then raise exception 'Unexpected Storage confirmation'; end if;
  -- A delayed response must never acknowledge a different batch.
  update tj_private.account_deletions
  set awaiting_storage = array(select path from unnest(batch) path where not path = any(confirmed))
  where user_id = target and awaiting_storage = batch;
end
$$;

create function public.tj_finish_account_deletion(target uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  perform pg_catalog.pg_advisory_xact_lock(tj_private.account_lock_key(target));
  if cardinality(public.tj_account_deletion_paths(target)) <> 0 then
    return false;
  end if;

  -- Delete sessions first so catalogue SET NULL relationships never try to
  -- update a fenced row. Profile deletion cascades to the rest of the app.
  delete from public.smoking_sessions where user_id = target;
  delete from public.profiles where id = target;

  -- GoTrue hard deletion removes auth.users. Explicitly handle legacy refresh
  -- tokens whose user_id is a string and may lack a cascading session FK.
  delete from auth.refresh_tokens where user_id = target::text;
  delete from auth.users where id = target;

  if exists (select 1 from auth.sessions where user_id = target)
     or exists (select 1 from auth.identities where user_id = target)
     or exists (select 1 from auth.refresh_tokens where user_id = target::text)
     or exists (select 1 from public.profiles where id = target)
     or exists (select 1 from public.pipes where user_id = target)
     or exists (select 1 from public.tobaccos where user_id = target)
     or exists (select 1 from public.cigars where user_id = target)
     or exists (select 1 from public.smoking_sessions where user_id = target)
     or exists (select 1 from public.smoking_session_receipts where user_id = target)
     or exists (select 1 from public.media where user_id = target) then
    raise exception 'Account deletion verification failed';
  end if;
  return true;
end
$$;

revoke all on function public.tj_begin_account_deletion(uuid),
  public.tj_account_deletion_paths(uuid), public.tj_acknowledge_account_photos(uuid, text[], text[]),
  public.tj_finish_account_deletion(uuid)
  from public, anon, authenticated;
grant execute on function public.tj_begin_account_deletion(uuid),
  public.tj_account_deletion_paths(uuid), public.tj_acknowledge_account_photos(uuid, text[], text[]),
  public.tj_finish_account_deletion(uuid)
  to service_role;

commit;
