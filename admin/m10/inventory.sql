begin isolation level repeatable read read only;
set local search_path = pg_catalog;
select json_build_object(
 'server', current_setting('server_version'),
 'tables', (select json_agg(n.nspname||'.'||c.relname order by c.oid)
   from pg_class c join pg_namespace n on n.oid=c.relnamespace
   where n.nspname in ('public','tj_private') and c.relkind in ('r','p')),
 'roles', (select json_agg(r order by rolname) from pg_roles r),
 'members', (select json_agg(m order by roleid,member,grantor) from pg_auth_members m),
 'extensions', (select json_agg(e order by extname) from pg_extension e),
 'policies', (select json_agg(p order by schemaname,tablename,policyname)
   from pg_policies p where schemaname in ('public','tj_private','storage','auth')),
 'triggers', (select json_agg(pg_get_triggerdef(t.oid) order by t.oid)
   from pg_trigger t where not t.tgisinternal and t.tgrelid in ('storage.objects'::regclass,'auth.users'::regclass)),
 'bucket', (select row_to_json(b) from storage.buckets b where id='journal-photos'),
 'objects', coalesce((select json_agg(o order by name) from storage.objects o where bucket_id='journal-photos'),'[]'),
 'media', coalesce((select json_agg(m order by object_path) from public.media m),'[]'),
 'counts', (select json_object_agg(name, n order by name) from (
   /* counts */
 ) counts)
);
commit;
