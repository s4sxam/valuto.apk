-- Filtered, cursor-paginated expense listing (BUG-02).
-- Keeps public.valuto_list intact for older clients while letting newer apps
-- filter by spaceType, month, and year in SQL and page past 1,000 records.

create index if not exists documents_expense_user_space_period_idx
  on valuto_private.documents (
    (data ->> 'userId'),
    (data ->> 'spaceType'),
    (data ->> 'year'),
    (data ->> 'month'),
    document_id
  )
  where collection_name = 'expenses';

create index if not exists documents_expense_family_space_period_idx
  on valuto_private.documents (
    (data ->> 'familyId'),
    (data ->> 'spaceType'),
    (data ->> 'year'),
    (data ->> 'month'),
    document_id
  )
  where collection_name = 'expenses';

create function valuto_private.valuto_list_v2(
  target_collection text,
  target_parent text,
  filter_key text,
  filter_value jsonb,
  space_type text default null,
  target_month integer default null,
  target_year integer default null,
  after_id text default null,
  result_limit integer default 1000
) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  caller_id text := auth.uid()::text;
  scoped boolean;
begin
  scoped := case target_collection
    when 'expenses' then target_parent = '' and (
      (filter_key = 'userId' and filter_value = to_jsonb(caller_id)) or
      (filter_key = 'familyId' and valuto_private.is_family_list_member(filter_value) = 'true'::jsonb)
    )
    else false
  end;

  if caller_id is null or not coalesce(scoped, false) then
    raise exception 'permission-denied' using errcode = '42501';
  end if;

  if space_type is not null and space_type not in ('PERSONAL', 'FAMILY') then
    raise exception 'Invalid space type' using errcode = '22023';
  end if;

  if target_month is not null and target_month not between 1 and 12 then
    raise exception 'Invalid month filter' using errcode = '22023';
  end if;

  if target_year is not null and target_year not between 2000 and 2100 then
    raise exception 'Invalid year filter' using errcode = '22023';
  end if;

  return (
    select coalesce(jsonb_agg(jsonb_build_object(
      'id', items.document_id, 'data', items.data, 'revision', items.revision::text
    ) order by items.document_id), '[]'::jsonb)
    from (
      select d.document_id, d.data, d.revision
      from valuto_private.documents d
      where d.collection_name = target_collection
        and d.parent_id = target_parent
        and case filter_key
          when 'userId' then d.data ->> 'userId' = filter_value #>> '{}'
          when 'familyId' then d.data ->> 'familyId' = filter_value #>> '{}'
          else false
        end
        and (space_type is null or d.data ->> 'spaceType' = space_type)
        and (target_month is null or d.data -> 'month' = to_jsonb(target_month))
        and (target_year is null or d.data -> 'year' = to_jsonb(target_year))
        and (after_id is null or d.document_id > after_id)
        and valuto_private.permits(target_collection, 'list', target_parent, d.document_id, d.data, null, '{}'::jsonb)
      order by d.document_id
      limit least(greatest(coalesce(result_limit, 1000), 1), 1000)
    ) items
  );
end;
$$;

create function public.valuto_list_v2(
  target_collection text,
  target_parent text,
  filter_key text,
  filter_value jsonb,
  space_type text default null,
  target_month integer default null,
  target_year integer default null,
  after_id text default null,
  result_limit integer default 1000
) returns jsonb
language sql stable security invoker set search_path = ''
as $$
  select valuto_private.valuto_list_v2(
    target_collection,
    target_parent,
    filter_key,
    filter_value,
    space_type,
    target_month,
    target_year,
    after_id,
    result_limit
  );
$$;

revoke all on function valuto_private.valuto_list_v2(text, text, text, jsonb, text, integer, integer, text, integer)
  from public, anon, authenticated;
grant execute on function valuto_private.valuto_list_v2(text, text, text, jsonb, text, integer, integer, text, integer)
  to authenticated;
revoke all on function public.valuto_list_v2(text, text, text, jsonb, text, integer, integer, text, integer)
  from public, anon, authenticated;
grant execute on function public.valuto_list_v2(text, text, text, jsonb, text, integer, integer, text, integer)
  to authenticated;
