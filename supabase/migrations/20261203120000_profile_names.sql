begin;

alter table public.profiles
  add column given_name text
    check (char_length(given_name) between 1 and 80 and given_name !~ '[[:cntrl:]]'),
  add column family_name text
    check (char_length(family_name) between 1 and 80 and family_name !~ '[[:cntrl:]]');

commit;
