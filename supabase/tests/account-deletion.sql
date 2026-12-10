-- Synthetic fixtures. Direct Storage row deletion below simulates an API
-- success in this minimal schema, which has no physical object backend.
\set ON_ERROR_STOP on
begin;

create function pg_temp.check_deletion(ok boolean, label text) returns void language plpgsql as $$
begin
  if ok is distinct from true then raise exception 'FAIL: %', label; end if;
  raise notice 'PASS: %', label;
end
$$;
create function pg_temp.expect_denied(command text) returns void language plpgsql as $$
begin
  begin
    execute command;
  exception when insufficient_privilege then
    return;
  end;
  raise exception 'Expected write or RPC denial';
end
$$;

insert into auth.users(id) values ('77777777-7777-7777-7777-777777777777'), ('88888888-8888-8888-8888-888888888888');
insert into auth.sessions(user_id) select id from auth.users where id::text like '7777%' or id::text like '8888%';
insert into auth.identities(user_id) select user_id from auth.sessions;
insert into auth.refresh_tokens(user_id) select user_id::text from auth.sessions;
insert into public.profiles(id) select user_id from auth.sessions;
insert into public.pipes(user_id,id,brand,model) select user_id,'shared','Test','Pipe' from auth.sessions;
insert into public.tobaccos(user_id,id,brand,name) select user_id,'shared','Test','Blend' from auth.sessions;
insert into public.cigars(user_id,id,brand,name) select user_id,'shared','Test','Cigar' from auth.sessions;
insert into public.smoking_sessions(user_id,id,kind,pipe_id,tobacco_id)
select user_id,'shared','pipe','shared','shared' from auth.sessions;
insert into public.smoking_session_receipts(user_id,id,request_digest)
select user_id,'shared','test' from auth.sessions;
insert into storage.objects(bucket_id,name,owner_id)
select 'journal-photos',user_id::text || '/pipe-photos/photo',user_id::text from auth.sessions;
insert into storage.objects(bucket_id,name)
values ('journal-photos','77777777-7777-7777-7777-777777777777/deep/nested/orphan');
insert into public.media(user_id,bucket_id,object_path,mime_type,size_bytes,pipe_id)
select user_id,'journal-photos',user_id::text || '/pipe-photos/photo','image/png',100,'shared' from auth.sessions;

set local role authenticated;
select set_config('request.jwt.claim.sub','77777777-7777-7777-7777-777777777777',true);
select pg_temp.expect_denied($sql$select public.tj_begin_account_deletion('88888888-8888-8888-8888-888888888888')$sql$);
select pg_temp.expect_denied($sql$select public.tj_account_deletion_paths('77777777-7777-7777-7777-777777777777')$sql$);
select pg_temp.expect_denied($sql$select public.tj_finish_account_deletion('77777777-7777-7777-7777-777777777777')$sql$);
reset role;

set local role service_role;
select public.tj_begin_account_deletion('77777777-7777-7777-7777-777777777777');
select public.tj_begin_account_deletion('77777777-7777-7777-7777-777777777777');
select pg_temp.check_deletion(public.tj_account_deletion_paths('77777777-7777-7777-7777-777777777777') = array[
  '77777777-7777-7777-7777-777777777777/deep/nested/orphan',
  '77777777-7777-7777-7777-777777777777/pipe-photos/photo'
], 'batch covers nested orphan and linked photo, excludes second owner');
select pg_temp.check_deletion(not public.tj_finish_account_deletion('77777777-7777-7777-7777-777777777777'), 'active Storage blocks finishing');
reset role;

set local role authenticated;
select pg_temp.expect_denied($sql$insert into storage.objects(bucket_id,name) values ('journal-photos','77777777-7777-7777-7777-777777777777/deep/late')$sql$);
select pg_temp.expect_denied($sql$update storage.objects set name='77777777-7777-7777-7777-777777777777/deep/renamed' where name='77777777-7777-7777-7777-777777777777/deep/nested/orphan'$sql$);
with removed as (delete from storage.objects returning name)
select pg_temp.check_deletion((select count(*)=0 from removed), 'ordinary photo removal is fenced too');
select pg_temp.expect_denied($sql$update public.profiles set given_name='Blocked' where id='77777777-7777-7777-7777-777777777777'$sql$);
select pg_temp.expect_denied($sql$insert into public.pipes(id,brand,model) values ('late','Test','Pipe')$sql$);
select pg_temp.expect_denied($sql$insert into public.smoking_session_receipts(user_id,id,request_digest) values ('77777777-7777-7777-7777-777777777777','late','test')$sql$);
select set_config('request.jwt.claim.sub','88888888-8888-8888-8888-888888888888',true);
update public.profiles set given_name='Still active' where id='88888888-8888-8888-8888-888888888888';
insert into storage.objects(bucket_id,name) values ('journal-photos','88888888-8888-8888-8888-888888888888/second');
reset role;

delete from storage.objects where name like '77777777-7777-7777-7777-777777777777/%';
set local role service_role;
select pg_temp.check_deletion(not public.tj_finish_account_deletion('77777777-7777-7777-7777-777777777777'),
  'unacknowledged Storage blocks finishing even after metadata disappears');
select public.tj_acknowledge_account_photos(
  '77777777-7777-7777-7777-777777777777',
  array['77777777-7777-7777-7777-777777777777/deep/nested/orphan','77777777-7777-7777-7777-777777777777/pipe-photos/photo'],
  array['77777777-7777-7777-7777-777777777777/deep/nested/orphan','77777777-7777-7777-7777-777777777777/pipe-photos/photo']
);
select pg_temp.check_deletion(public.tj_finish_account_deletion('77777777-7777-7777-7777-777777777777'), 'Auth and application deletion succeeds only after Storage confirmation');
select pg_temp.check_deletion(public.tj_finish_account_deletion('77777777-7777-7777-7777-777777777777'), 'already completed attempts are harmless at service level');
reset role;

select pg_temp.check_deletion(
  not exists (select 1 from auth.users where id='77777777-7777-7777-7777-777777777777') and
  not exists (select 1 from tj_private.account_deletions where user_id='77777777-7777-7777-7777-777777777777') and
  (select count(*)=1 from auth.identities where user_id='88888888-8888-8888-8888-888888888888') and
  (select count(*)=1 from auth.sessions where user_id='88888888-8888-8888-8888-888888888888') and
  (select count(*)=1 from auth.refresh_tokens where user_id='88888888-8888-8888-8888-888888888888') and
  (select count(*)=1 from public.smoking_session_receipts where user_id='88888888-8888-8888-8888-888888888888') and
  (select count(*)=1 from public.media where user_id='88888888-8888-8888-8888-888888888888') and
  (select count(*)=2 from storage.objects where name like '88888888-8888-8888-8888-888888888888/%'),
  'marker disappears and second account retains its data, session and photographs'
);
set local role authenticated;
select set_config('request.jwt.claim.sub','77777777-7777-7777-7777-777777777777',true);
select pg_temp.expect_denied($sql$insert into storage.objects(bucket_id,name) values ('journal-photos','77777777-7777-7777-7777-777777777777/stale-token')$sql$);
select pg_temp.expect_denied($sql$insert into public.profiles(id) values ('77777777-7777-7777-7777-777777777777')$sql$);
rollback;
