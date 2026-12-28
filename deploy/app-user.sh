#!/bin/sh
# Gives the app a database user of its own, for the app-user service of compose.yaml. It owns the
# database, so it can migrate it, but nothing else on the server. Runs on every start: databases
# made before the app had one, and backups of them, become its own then.
# psql connects with the usual PGHOST, PGUSER, PGPASSWORD and PGDATABASE.
set -eu

psql --no-psqlrc --quiet --set=ON_ERROR_STOP=1 --single-transaction <<'SQL'
\getenv password APP_DATABASE_PASSWORD
\getenv database PGDATABASE

select 'create role kanbranch_app'
where not exists (select from pg_roles where rolname = 'kanbranch_app') \gexec
alter role kanbranch_app login nosuperuser nocreatedb nocreaterole password :'password';
alter database :"database" owner to kanbranch_app;

-- Sequences and indexes follow the tables they belong to. The schema public belongs to whoever
-- owns the database.
do $$
declare
  change text;
begin
  for change in
    with app_schemas as (
      select oid, nspname, nspowner from pg_namespace
      where nspname not like 'pg\_%' and nspname <> 'information_schema'
    )
    select format('alter schema %I owner to kanbranch_app', nspname)
    from app_schemas
    where nspname <> 'public' and nspowner <> 'kanbranch_app'::regrole
    union all
    select format('alter table %s owner to kanbranch_app', c.oid::regclass)
    from pg_class c join app_schemas s on s.oid = c.relnamespace
    where c.relkind in ('r', 'p', 'v', 'm') and c.relowner <> 'kanbranch_app'::regrole
    union all
    select format('alter type %s owner to kanbranch_app', t.oid::regtype)
    from pg_type t join app_schemas s on s.oid = t.typnamespace
    where t.typtype in ('e', 'd') and t.typowner <> 'kanbranch_app'::regrole
    union all
    select format('alter routine %s owner to kanbranch_app', p.oid::regprocedure)
    from pg_proc p join app_schemas s on s.oid = p.pronamespace
    where p.proowner <> 'kanbranch_app'::regrole
  loop
    execute change;
  end loop;
end
$$;
SQL
echo "The app's database user is ready."
