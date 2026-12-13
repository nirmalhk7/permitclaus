begin;
create schema if not exists regulations;
revoke all on schema regulations from public;
do $$
begin
 if not exists (select from pg_roles where rolname='permit_reader') then
   create role permit_reader login noinherit nocreatedb nocreaterole;
 end if;
end $$;
create table if not exists regulations.catalog(
 city text not null,
 kind text not null,
 title text not null,
 url text not null check (url like 'https://%'),
 origin text not null check (origin like 'https://%'),
 observed date not null,
 zone text not null default '',
 active boolean not null default true,
 search tsvector generated always as (to_tsvector('english',title)) stored,
 primary key(city,kind,zone,url,title)
);
create index if not exists catalog_search on regulations.catalog using gin(search);
create index if not exists catalog_zone on regulations.catalog(city,zone) where active;
create index if not exists catalog_section on regulations.catalog(city,(split_part(split_part(title,'§',2),' ',1))) where active and kind='section';
create index if not exists catalog_archive on regulations.catalog(city,(split_part(split_part(title,'§',2),' ',1))) where active and kind='archive';
create or replace function regulations.lookup(place text, district text, topics text, overlays text[])
returns table(kind text,title text,url text,origin text,observed date)
language sql stable security invoker set search_path=pg_catalog as $$
 with terms as (
   select to_tsquery('english',nullif(replace(trim(topics),' ',' | '),'')) q
 ), ranked as (
   select r.kind,r.title,r.url,r.origin,r.observed,
     case when r.kind in ('section','archive') and split_part(split_part(r.title,'§',2),' ',1)=any(string_to_array(topics,' ')) then 5
          when r.zone<>'' and r.zone=district then 4
          when r.kind='special' and r.title=any(overlays) then 3
          when r.kind='directory' then 1 else 2 end priority,
     ts_rank(r.search,q) * case when r.kind='archive' then 0.45 else 1 end score
   from regulations.catalog r cross join terms
   where r.city=place and r.active and
     ((r.zone<>'' and r.zone=district) or (r.kind='special' and r.title=any(overlays))
      or (r.kind in ('section','archive') and split_part(split_part(r.title,'§',2),' ',1)=any(string_to_array(topics,' ')))
      or r.kind='directory' or (r.zone='' and r.kind<>'special' and r.search @@ q))
 )
 select kind,title,url,origin,observed from ranked
 order by priority desc,score desc nulls last,title,url limit 24
$$;
revoke all on regulations.catalog from public,permit_reader;
revoke all on function regulations.lookup(text,text,text,text[]) from public;
grant usage on schema regulations to permit_reader;
grant select on regulations.catalog to permit_reader;
grant execute on function regulations.lookup(text,text,text,text[]) to permit_reader;
alter role permit_reader set default_transaction_read_only=on;
commit;
