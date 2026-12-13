begin;
insert into regulations.catalog(city,kind,title,url,origin,observed,zone) values
 ('us-ca-sf','zoning','Mixed Use','https://example.org/1','https://example.org/',current_date,'CMUO'),
 ('us-ca-oak','zoning','Wrong City','https://example.org/1','https://example.org/',current_date,'CMUO'),
 ('us-ca-sf','section','SF Planning §134.1 coverage','https://example.org/3','https://example.org/',current_date,''),
 ('us-ca-sf','archive','SF Planning §303 historical','https://example.org/4','https://example.org/',current_date,''),
 ('us-ca-sf','permit','Electrical inspection','https://example.org/2','https://example.org/',current_date,'');
set local role permit_reader;
do $$
begin
 if not exists(select from regulations.lookup('us-ca-sf','CMUO','',array[]::text[]) where title='Mixed Use')
 or not exists(select from regulations.lookup('us-ca-sf','','134.1',array[]::text[]) where title='SF Planning §134.1 coverage')
 or not exists(select from regulations.lookup('us-ca-sf','','303',array[]::text[]) where title='SF Planning §303 historical')
 or exists (select from regulations.lookup('us-ca-sf','CMUO','',array[]::text[]) where title='Wrong City')
 or not exists(select from regulations.lookup('us-ca-sf','','electrical',array[]::text[]) where title='Electrical inspection')
 then raise exception 'wrong city or search result'; end if;
 begin
  delete from regulations.catalog where false;
  raise exception 'reader can delete';
 exception when insufficient_privilege then null; end;
 if has_table_privilege('regulations.catalog','INSERT,UPDATE,TRUNCATE') or has_schema_privilege('regulations','CREATE')
 then raise exception 'reader can write'; end if;
end $$;
rollback;
