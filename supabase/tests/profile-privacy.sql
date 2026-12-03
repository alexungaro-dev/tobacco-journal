begin;

insert into auth.users (id) values ('66666666-6666-6666-6666-666666666666');
insert into public.profiles(id, display_name) values ('66666666-6666-6666-6666-666666666666', 'Other');

set local role authenticated;
select set_config('request.jwt.claim.sub','55555555-5555-5555-5555-555555555555',true);
do $$
begin
  if (select count(*) from public.profiles) <> 1 then raise exception 'Profile isolation failed'; end if;
  if not exists (select 1 from public.profiles where display_name = 'Legacy'
      and given_name is null and family_name is null) then raise exception 'Legacy profile changed'; end if;
  update public.profiles set given_name = 'Éléonore', family_name = '李';
  if not exists (select 1 from public.profiles where given_name = 'Éléonore' and family_name = '李') then
    raise exception 'Unicode names not saved';
  end if;
  update public.profiles set given_name = 'Forbidden' where id = '66666666-6666-6666-6666-666666666666';
  if found then raise exception 'Cross-account name update allowed'; end if;
  begin
    update public.profiles set given_name = repeat('李',81);
    raise exception 'Oversized name allowed';
  exception when check_violation then null;
  end;
  begin
    update public.profiles set family_name = E'some\nname';
    raise exception 'Control character allowed';
  exception when check_violation then null;
  end;
  update public.profiles set given_name = null, family_name = null;
  if has_function_privilege(current_user, 'public.tj_before_user_created(jsonb)', 'execute') then
    raise exception 'Client can execute hook';
  end if;
end $$;

reset role;
set local role anon;
do $$
begin
  if has_table_privilege(current_user, 'public.profiles', 'select')
      or has_function_privilege(current_user, 'public.tj_before_user_created(jsonb)', 'execute') then
    raise exception 'Unexpected anonymous privilege';
  end if;
end $$;

reset role;
set local role supabase_auth_admin;
do $$
declare
  allowed jsonb := '{"user":{"app_metadata":{"provider":"email"},"is_anonymous":false,"user_metadata":{"age_declaration":{"affirmed":true,"version":"2026-12-03-v1"}}}}';
  rejected jsonb;
begin
  if public.tj_before_user_created(allowed) <> '{}'::jsonb then raise exception 'Valid signup rejected'; end if;
  foreach rejected in array array[
    '{}'::jsonb,
    allowed #- '{user,user_metadata,age_declaration}',
    jsonb_set(allowed,'{user,user_metadata,age_declaration,affirmed}','false'),
    jsonb_set(allowed,'{user,user_metadata,age_declaration,affirmed}','"true"'),
    jsonb_set(allowed,'{user,user_metadata,age_declaration,version}','"old"'),
    jsonb_set(allowed,'{user,app_metadata,provider}','"google"'),
    jsonb_set(allowed,'{user,is_anonymous}','true')
  ] loop
    if public.tj_before_user_created(rejected) #>> '{error,http_code}' is distinct from '400' then
      raise exception 'Invalid signup accepted';
    end if;
  end loop;
end $$;
rollback;
