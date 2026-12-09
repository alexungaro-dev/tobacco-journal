-- Installation only. Select the function as Before User Created in Auth to activate it.
begin;

create function public.tj_before_user_created(event jsonb)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select case
    when event #>> '{user,app_metadata,provider}' = 'email'
      and event #> '{user,is_anonymous}' = 'false'::jsonb
      and event #> '{user,user_metadata,age_declaration}' =
        '{"affirmed":true,"version":"2026-12-03-v1"}'::jsonb
    then '{}'::jsonb
    else '{"error":{"http_code":400,"message":"Registration requires the current age declaration and email signup."}}'::jsonb
  end
$$;

grant usage on schema public to supabase_auth_admin;
revoke all on function public.tj_before_user_created(jsonb) from public, anon, authenticated;
grant execute on function public.tj_before_user_created(jsonb) to supabase_auth_admin;

commit;
