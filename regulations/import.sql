begin;
create temp table incoming(city text,kind text,title text,url text,origin text,observed date,zone text) on commit drop;
\copy incoming from 'references.csv' with (format csv, header true, force_not_null(zone))
do $$
begin
 if (select count(distinct city) from incoming)<>1 then raise exception 'Expected a single-city snapshot'; end if;
 if exists (select kind from regulations.catalog where city=(select city from incoming limit 1) and active
            except select kind from incoming) then raise exception 'Missing source family'; end if;
end $$;
update regulations.catalog set active=false where city=(select city from incoming limit 1);
insert into regulations.catalog(city,kind,title,url,origin,observed,zone)
 select distinct city,kind,title,url,origin,observed,zone from incoming
 on conflict(city,kind,zone,url,title) do update
 set observed=excluded.observed, origin=excluded.origin, active=true;
commit;
