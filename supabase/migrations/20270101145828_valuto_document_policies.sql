-- Valuto document data. Keep this schema outside the PostgREST exposed schemas.
-- Only the authenticated RPCs at the end can operate on these rows.
create schema valuto_private;
revoke all on schema valuto_private from public, anon, authenticated;

create table valuto_private.documents (
  collection_name text not null,
  parent_id text not null default '',
  document_id text not null,
  data jsonb not null check (jsonb_typeof(data) = 'object'),
  revision bigint generated always as identity,
  primary key (collection_name, parent_id, document_id)
);

alter table valuto_private.documents enable row level security;
revoke all on table valuto_private.documents from public, anon, authenticated;

create index documents_expense_user_idx on valuto_private.documents ((data ->> 'userId'), document_id)
  where collection_name = 'expenses';
create index documents_expense_family_idx on valuto_private.documents ((data ->> 'familyId'), document_id)
  where collection_name = 'expenses';
create index documents_budget_owner_idx on valuto_private.documents ((data ->> 'ownerId'), document_id)
  where collection_name = 'budgets';
create index documents_family_members_idx on valuto_private.documents using gin ((data -> 'members'))
  where collection_name = 'families';

create function valuto_private.actor() returns jsonb
language sql stable set search_path = ''
as $$
  select to_jsonb(auth.uid()::text);
$$;

create function valuto_private.verified() returns jsonb
language sql stable set search_path = ''
as $$
  select to_jsonb(exists (
    select 1 from auth.users
    where id = auth.uid() and email_confirmed_at is not null and not is_anonymous
  ));
$$;

create function valuto_private.request_time() returns jsonb
language sql stable set search_path = ''
as $$
  select to_jsonb(to_char(statement_timestamp() at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'));
$$;

create function valuto_private.is_timestamp(value jsonb) returns jsonb
language sql immutable set search_path = ''
as $$
  select to_jsonb(jsonb_typeof(value) = 'string'
    and (value #>> '{}') ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}[.][0-9]{3}Z$'
    and pg_input_is_valid(value #>> '{}', 'timestamp with time zone'));
$$;

create function valuto_private.json_number(value jsonb) returns numeric
language sql immutable set search_path = ''
as $$
  select case when jsonb_typeof(value) = 'number' then (value #>> '{}')::numeric end;
$$;

create function valuto_private.json_size(value jsonb) returns jsonb
language sql immutable set search_path = ''
as $$
  select to_jsonb(case jsonb_typeof(value)
    when 'string' then char_length(value #>> '{}')
    when 'array' then jsonb_array_length(value)
    when 'object' then (select count(*) from jsonb_object_keys(value))
  end);
$$;

create function valuto_private.json_keys(value jsonb) returns jsonb
language sql immutable set search_path = ''
as $$
  select case when jsonb_typeof(value) = 'object' then (
    select coalesce(jsonb_agg(key), '[]') from jsonb_object_keys(value) as keys(key)
  ) end;
$$;

create function valuto_private.json_contains(container jsonb, value jsonb) returns jsonb
language sql immutable set search_path = ''
as $$
  select case jsonb_typeof(container)
    when 'array' then to_jsonb(container @> jsonb_build_array(value))
    when 'object' then to_jsonb(container ? (value #>> '{}'))
  end;
$$;

create function valuto_private.json_diff(new_data jsonb, old_data jsonb) returns jsonb
language sql immutable set search_path = ''
as $$
  select case when jsonb_typeof(new_data) = 'object' and jsonb_typeof(old_data) = 'object' then (
    select jsonb_build_object(
      'affectedKeys', coalesce(jsonb_agg(key) filter (where n.value is distinct from o.value), '[]'),
      'addedKeys', coalesce(jsonb_agg(key) filter (where o.key is null), '[]'),
      'removedKeys', coalesce(jsonb_agg(key) filter (where n.key is null), '[]'),
      'changedKeys', coalesce(jsonb_agg(key) filter (
        where n.key is not null and o.key is not null and n.value is distinct from o.value
      ), '[]')
    )
    from jsonb_each(new_data) n full join jsonb_each(old_data) o using (key)
  ) end;
$$;

create function valuto_private.get_data(target_collection text, target_id text) returns jsonb
language sql stable set search_path = ''
as $$
  select data from valuto_private.documents
  where collection_name = target_collection and parent_id = '' and document_id = target_id;
$$;

create function valuto_private.get_after(target_collection text, target_id text, after_data jsonb) returns jsonb
language sql stable set search_path = ''
as $$
  select case when after_data ? (target_collection || '/' || target_id)
    then nullif(after_data -> (target_collection || '/' || target_id), 'null'::jsonb)
    else valuto_private.get_data(target_collection, target_id)
  end;
$$;

-- Collection and field validation below follows docs/legacy/firestore.rules.
-- PostgreSQL JSON null and an absent JSON key remain distinct.

create function valuto_private.is_valid_id(id jsonb) returns jsonb
language sql stable set search_path = ''
as $$
  select to_jsonb((jsonb_typeof(id) = 'string'
    and valuto_private.json_number(valuto_private.json_size(id)) >= valuto_private.json_number('1'::jsonb)
    and valuto_private.json_number(valuto_private.json_size(id)) <= valuto_private.json_number('128'::jsonb)
    and (id #>> '{}') ~ ('(?p)\A(?:' || ('"^[a-zA-Z0-9_\\-]+$"'::jsonb #>> '{}') || ')\Z')));
$$;

create function valuto_private.is_valid_budget_id(id jsonb) returns jsonb
language sql stable set search_path = ''
as $$
  select to_jsonb((jsonb_typeof(id) = 'string'
    and valuto_private.json_number(valuto_private.json_size(id)) >= valuto_private.json_number('1'::jsonb)
    and valuto_private.json_number(valuto_private.json_size(id)) <= valuto_private.json_number('150'::jsonb)
    and (id #>> '{}') ~ ('(?p)\A(?:' || ('"^[a-zA-Z0-9_\\-]+$"'::jsonb #>> '{}') || ')\Z')));
$$;

create function valuto_private.is_valid_optional_id(id jsonb) returns jsonb
language sql stable set search_path = ''
as $$
  select to_jsonb((jsonb_typeof(id) = 'string'
    and valuto_private.json_number(valuto_private.json_size(id)) <= valuto_private.json_number('128'::jsonb)
    and (id #>> '{}') ~ ('(?p)\A(?:' || ('"^([a-zA-Z0-9_\\-]+)?$"'::jsonb #>> '{}') || ')\Z')));
$$;

create function valuto_private.is_valid_username(u jsonb) returns jsonb
language sql stable set search_path = ''
as $$
  select to_jsonb((jsonb_typeof(u) = 'string'
    and valuto_private.json_number(valuto_private.json_size(u)) >= valuto_private.json_number('3'::jsonb)
    and valuto_private.json_number(valuto_private.json_size(u)) <= valuto_private.json_number('20'::jsonb)
    and (u #>> '{}') ~ ('(?p)\A(?:' || ('"^[a-z0-9_]{3,20}$"'::jsonb #>> '{}') || ')\Z')));
$$;

create function valuto_private.is_valid_optional_username(u jsonb) returns jsonb
language sql stable set search_path = ''
as $$
  select to_jsonb((jsonb_typeof(u) = 'string'
    and valuto_private.json_number(valuto_private.json_size(u)) <= valuto_private.json_number('20'::jsonb)
    and (u #>> '{}') ~ ('(?p)\A(?:' || ('"^([a-z0-9_]{3,20})?$"'::jsonb #>> '{}') || ')\Z')));
$$;

create function valuto_private.is_valid_photo_url(url jsonb) returns jsonb
language sql stable set search_path = ''
as $$
  select to_jsonb((jsonb_typeof(url) = 'string'
    and valuto_private.json_number(valuto_private.json_size(url)) <= valuto_private.json_number('20000'::jsonb)
    and (url = '""'::jsonb
      or (url #>> '{}') ~ ('(?p)\A(?:' || ('"^https://.*"'::jsonb #>> '{}') || ')\Z')
      or (url #>> '{}') ~ ('(?p)\A(?:' || ('"^data:image/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$"'::jsonb #>> '{}') || ')\Z'))));
$$;

create function valuto_private.is_family_member(family_id jsonb) returns jsonb
language sql stable set search_path = ''
as $$
  select to_jsonb((valuto_private.actor() is not null
    and (valuto_private.is_valid_id(family_id) = 'true'::jsonb)
    and valuto_private.get_data(('"families"'::jsonb #>> '{}'), (family_id #>> '{}')) is not null
    and (valuto_private.json_contains((valuto_private.get_data(('"families"'::jsonb #>> '{}'), (family_id #>> '{}')) -> 'members'), valuto_private.actor()) = 'true'::jsonb)));
$$;

create function valuto_private.is_family_list_member(family_id jsonb) returns jsonb
language sql stable set search_path = ''
as $$
  select to_jsonb((valuto_private.actor() is not null
    and jsonb_typeof(family_id) = 'string'
    and valuto_private.json_number(valuto_private.json_size(family_id)) >= valuto_private.json_number('1'::jsonb)
    and valuto_private.json_number(valuto_private.json_size(family_id)) <= valuto_private.json_number('128'::jsonb)
    and valuto_private.get_data(('"families"'::jsonb #>> '{}'), (family_id #>> '{}')) is not null
    and (valuto_private.json_contains((valuto_private.get_data(('"families"'::jsonb #>> '{}'), (family_id #>> '{}')) -> 'members'), valuto_private.actor()) = 'true'::jsonb)));
$$;

create function valuto_private.family_admins_list(fam_data jsonb) returns jsonb
language sql stable set search_path = ''
as $$
  select (case when (to_jsonb(((valuto_private.json_contains(fam_data, '"admins"'::jsonb) = 'true'::jsonb)
    and jsonb_typeof((fam_data -> 'admins')) = 'array'
    and valuto_private.json_number(valuto_private.json_size((fam_data -> 'admins'))) > valuto_private.json_number('0'::jsonb))) = 'true'::jsonb) then (fam_data -> 'admins') else jsonb_build_array((fam_data -> 'createdBy')) end);
$$;

create function valuto_private.is_family_admin_data(fam_data jsonb) returns jsonb
language sql stable set search_path = ''
as $$
  select to_jsonb((valuto_private.actor() is not null
    and (valuto_private.json_contains(valuto_private.family_admins_list(fam_data), valuto_private.actor()) = 'true'::jsonb)));
$$;

create function valuto_private.is_family_admin(family_id jsonb) returns jsonb
language sql stable set search_path = ''
as $$
  select to_jsonb((valuto_private.actor() is not null
    and (valuto_private.is_valid_id(family_id) = 'true'::jsonb)
    and valuto_private.get_data(('"families"'::jsonb #>> '{}'), (family_id #>> '{}')) is not null
    and (valuto_private.is_family_admin_data(valuto_private.get_data(('"families"'::jsonb #>> '{}'), (family_id #>> '{}'))) = 'true'::jsonb)));
$$;

create function valuto_private.is_valid_user_profile(data jsonb) returns jsonb
language sql stable set search_path = ''
as $$
  select to_jsonb(((valuto_private.json_keys(data)) @> (jsonb_build_array('"uid"'::jsonb, '"name"'::jsonb, '"email"'::jsonb, '"photoUrl"'::jsonb, '"familyId"'::jsonb, '"emoji"'::jsonb, '"createdAt"'::jsonb))
    and (valuto_private.json_keys(data)) <@ (jsonb_build_array('"uid"'::jsonb, '"name"'::jsonb, '"username"'::jsonb, '"email"'::jsonb, '"photoUrl"'::jsonb, '"familyId"'::jsonb, '"pendingFamilyId"'::jsonb, '"emoji"'::jsonb, '"profileCompleted"'::jsonb, '"createdAt"'::jsonb))
    and (valuto_private.is_valid_id((data -> 'uid')) = 'true'::jsonb)
    and (data -> 'uid') = valuto_private.actor()
    and jsonb_typeof((data -> 'name')) = 'string'
    and valuto_private.json_number(valuto_private.json_size((data -> 'name'))) >= valuto_private.json_number('1'::jsonb)
    and valuto_private.json_number(valuto_private.json_size((data -> 'name'))) <= valuto_private.json_number('100'::jsonb)
    and (not (valuto_private.json_contains(data, '"username"'::jsonb) = 'true'::jsonb)
      or (valuto_private.is_valid_optional_username((data -> 'username')) = 'true'::jsonb))
    and jsonb_typeof((data -> 'email')) = 'string'
    and valuto_private.json_number(valuto_private.json_size((data -> 'email'))) <= valuto_private.json_number('200'::jsonb)
    and (valuto_private.is_valid_photo_url((data -> 'photoUrl')) = 'true'::jsonb)
    and (valuto_private.is_valid_optional_id((data -> 'familyId')) = 'true'::jsonb)
    and (not (valuto_private.json_contains(data, '"pendingFamilyId"'::jsonb) = 'true'::jsonb)
      or (valuto_private.is_valid_optional_id((data -> 'pendingFamilyId')) = 'true'::jsonb))
    and jsonb_typeof((data -> 'emoji')) = 'string'
    and valuto_private.json_number(valuto_private.json_size((data -> 'emoji'))) >= valuto_private.json_number('1'::jsonb)
    and valuto_private.json_number(valuto_private.json_size((data -> 'emoji'))) <= valuto_private.json_number('16'::jsonb)
    and (not (valuto_private.json_contains(data, '"profileCompleted"'::jsonb) = 'true'::jsonb)
      or jsonb_typeof((data -> 'profileCompleted')) = 'boolean')
    and (valuto_private.is_timestamp((data -> 'createdAt')) = 'true'::jsonb)));
$$;

create function valuto_private.is_valid_public_profile(data jsonb) returns jsonb
language sql stable set search_path = ''
as $$
  select to_jsonb(((valuto_private.json_keys(data)) @> (jsonb_build_array('"uid"'::jsonb, '"name"'::jsonb, '"username"'::jsonb, '"emoji"'::jsonb, '"photoUrl"'::jsonb, '"updatedAt"'::jsonb))
    and (valuto_private.json_keys(data)) <@ (jsonb_build_array('"uid"'::jsonb, '"name"'::jsonb, '"username"'::jsonb, '"emoji"'::jsonb, '"photoUrl"'::jsonb, '"updatedAt"'::jsonb))
    and (valuto_private.is_valid_id((data -> 'uid')) = 'true'::jsonb)
    and (data -> 'uid') = valuto_private.actor()
    and jsonb_typeof((data -> 'name')) = 'string'
    and valuto_private.json_number(valuto_private.json_size((data -> 'name'))) >= valuto_private.json_number('1'::jsonb)
    and valuto_private.json_number(valuto_private.json_size((data -> 'name'))) <= valuto_private.json_number('100'::jsonb)
    and (valuto_private.is_valid_username((data -> 'username')) = 'true'::jsonb)
    and jsonb_typeof((data -> 'emoji')) = 'string'
    and valuto_private.json_number(valuto_private.json_size((data -> 'emoji'))) >= valuto_private.json_number('1'::jsonb)
    and valuto_private.json_number(valuto_private.json_size((data -> 'emoji'))) <= valuto_private.json_number('16'::jsonb)
    and (valuto_private.is_valid_photo_url((data -> 'photoUrl')) = 'true'::jsonb)
    and (valuto_private.is_timestamp((data -> 'updatedAt')) = 'true'::jsonb)));
$$;

create function valuto_private.is_valid_username_claim(data jsonb, username_id jsonb) returns jsonb
language sql stable set search_path = ''
as $$
  select to_jsonb(((valuto_private.json_keys(data)) @> (jsonb_build_array('"username"'::jsonb, '"uid"'::jsonb, '"name"'::jsonb, '"emoji"'::jsonb, '"photoUrl"'::jsonb, '"createdAt"'::jsonb))
    and (valuto_private.json_keys(data)) <@ (jsonb_build_array('"username"'::jsonb, '"uid"'::jsonb, '"name"'::jsonb, '"emoji"'::jsonb, '"photoUrl"'::jsonb, '"createdAt"'::jsonb))
    and (valuto_private.is_valid_username((data -> 'username')) = 'true'::jsonb)
    and (data -> 'username') = username_id
    and (valuto_private.is_valid_id((data -> 'uid')) = 'true'::jsonb)
    and (data -> 'uid') = valuto_private.actor()
    and jsonb_typeof((data -> 'name')) = 'string'
    and valuto_private.json_number(valuto_private.json_size((data -> 'name'))) >= valuto_private.json_number('1'::jsonb)
    and valuto_private.json_number(valuto_private.json_size((data -> 'name'))) <= valuto_private.json_number('100'::jsonb)
    and jsonb_typeof((data -> 'emoji')) = 'string'
    and valuto_private.json_number(valuto_private.json_size((data -> 'emoji'))) >= valuto_private.json_number('1'::jsonb)
    and valuto_private.json_number(valuto_private.json_size((data -> 'emoji'))) <= valuto_private.json_number('16'::jsonb)
    and (valuto_private.is_valid_photo_url((data -> 'photoUrl')) = 'true'::jsonb)
    and (valuto_private.is_timestamp((data -> 'createdAt')) = 'true'::jsonb)));
$$;

create function valuto_private.is_valid_family_group(data jsonb) returns jsonb
language sql stable set search_path = ''
as $$
  select to_jsonb(((valuto_private.json_keys(data)) @> (jsonb_build_array('"id"'::jsonb, '"name"'::jsonb, '"createdBy"'::jsonb, '"members"'::jsonb, '"monthlyBudget"'::jsonb, '"createdAt"'::jsonb))
    and (valuto_private.json_keys(data)) <@ (jsonb_build_array('"id"'::jsonb, '"name"'::jsonb, '"createdBy"'::jsonb, '"admins"'::jsonb, '"members"'::jsonb, '"monthlyBudget"'::jsonb, '"createdAt"'::jsonb, '"memberProfiles"'::jsonb))
    and (valuto_private.is_valid_id((data -> 'id')) = 'true'::jsonb)
    and jsonb_typeof((data -> 'name')) = 'string'
    and valuto_private.json_number(valuto_private.json_size((data -> 'name'))) >= valuto_private.json_number('1'::jsonb)
    and valuto_private.json_number(valuto_private.json_size((data -> 'name'))) <= valuto_private.json_number('30'::jsonb)
    and (valuto_private.is_valid_id((data -> 'createdBy')) = 'true'::jsonb)
    and (not (valuto_private.json_contains(data, '"admins"'::jsonb) = 'true'::jsonb)
      or (jsonb_typeof((data -> 'admins')) = 'array'
        and valuto_private.json_number(valuto_private.json_size((data -> 'admins'))) >= valuto_private.json_number('0'::jsonb)
        and valuto_private.json_number(valuto_private.json_size((data -> 'admins'))) <= valuto_private.json_number('20'::jsonb)
        and (valuto_private.json_size((data -> 'admins')) = '0'::jsonb
          or jsonb_typeof(((data -> 'admins') -> 0)) = 'string')))
    and jsonb_typeof((data -> 'members')) = 'array'
    and valuto_private.json_number(valuto_private.json_size((data -> 'members'))) >= valuto_private.json_number('0'::jsonb)
    and valuto_private.json_number(valuto_private.json_size((data -> 'members'))) <= valuto_private.json_number('20'::jsonb)
    and (valuto_private.json_size((data -> 'members')) = '0'::jsonb
      or jsonb_typeof(((data -> 'members') -> 0)) = 'string')
    and jsonb_typeof((data -> 'monthlyBudget')) = 'number'
    and valuto_private.json_number((data -> 'monthlyBudget')) > valuto_private.json_number('0'::jsonb)
    and valuto_private.json_number((data -> 'monthlyBudget')) <= valuto_private.json_number('10000000'::jsonb)
    and (valuto_private.is_timestamp((data -> 'createdAt')) = 'true'::jsonb)
    and (not (valuto_private.json_contains(data, '"memberProfiles"'::jsonb) = 'true'::jsonb)
      or (jsonb_typeof((data -> 'memberProfiles')) = 'object'
        and valuto_private.json_number(valuto_private.json_size((data -> 'memberProfiles'))) <= valuto_private.json_number('20'::jsonb)))));
$$;

create function valuto_private.is_valid_join_request(data jsonb, family_id jsonb, request_id jsonb) returns jsonb
language sql stable set search_path = ''
as $$
  select to_jsonb(((valuto_private.json_keys(data)) @> (jsonb_build_array('"uid"'::jsonb, '"familyId"'::jsonb, '"name"'::jsonb, '"username"'::jsonb, '"emoji"'::jsonb, '"status"'::jsonb, '"createdAt"'::jsonb))
    and (valuto_private.json_keys(data)) <@ (jsonb_build_array('"uid"'::jsonb, '"familyId"'::jsonb, '"name"'::jsonb, '"username"'::jsonb, '"emoji"'::jsonb, '"photoUrl"'::jsonb, '"status"'::jsonb, '"createdAt"'::jsonb))
    and (valuto_private.is_valid_id((data -> 'uid')) = 'true'::jsonb)
    and (data -> 'uid') = valuto_private.actor()
    and (data -> 'uid') = request_id
    and (valuto_private.is_valid_id((data -> 'familyId')) = 'true'::jsonb)
    and (data -> 'familyId') = family_id
    and jsonb_typeof((data -> 'name')) = 'string'
    and valuto_private.json_number(valuto_private.json_size((data -> 'name'))) >= valuto_private.json_number('1'::jsonb)
    and valuto_private.json_number(valuto_private.json_size((data -> 'name'))) <= valuto_private.json_number('100'::jsonb)
    and (valuto_private.is_valid_optional_username((data -> 'username')) = 'true'::jsonb)
    and jsonb_typeof((data -> 'emoji')) = 'string'
    and valuto_private.json_number(valuto_private.json_size((data -> 'emoji'))) >= valuto_private.json_number('1'::jsonb)
    and valuto_private.json_number(valuto_private.json_size((data -> 'emoji'))) <= valuto_private.json_number('16'::jsonb)
    and (not (valuto_private.json_contains(data, '"photoUrl"'::jsonb) = 'true'::jsonb)
      or (valuto_private.is_valid_photo_url((data -> 'photoUrl')) = 'true'::jsonb))
    and (data -> 'status') = '"PENDING"'::jsonb
    and (valuto_private.is_timestamp((data -> 'createdAt')) = 'true'::jsonb)));
$$;

create function valuto_private.is_valid_category(data jsonb) returns jsonb
language sql stable set search_path = ''
as $$
  select to_jsonb(((valuto_private.json_keys(data)) @> (jsonb_build_array('"id"'::jsonb, '"name"'::jsonb, '"emoji"'::jsonb, '"colorHex"'::jsonb, '"isDefault"'::jsonb))
    and (valuto_private.json_keys(data)) <@ (jsonb_build_array('"id"'::jsonb, '"name"'::jsonb, '"emoji"'::jsonb, '"colorHex"'::jsonb, '"isDefault"'::jsonb))
    and (valuto_private.is_valid_id((data -> 'id')) = 'true'::jsonb)
    and jsonb_typeof((data -> 'name')) = 'string'
    and valuto_private.json_number(valuto_private.json_size((data -> 'name'))) >= valuto_private.json_number('1'::jsonb)
    and valuto_private.json_number(valuto_private.json_size((data -> 'name'))) <= valuto_private.json_number('20'::jsonb)
    and jsonb_typeof((data -> 'emoji')) = 'string'
    and valuto_private.json_number(valuto_private.json_size((data -> 'emoji'))) >= valuto_private.json_number('1'::jsonb)
    and valuto_private.json_number(valuto_private.json_size((data -> 'emoji'))) <= valuto_private.json_number('16'::jsonb)
    and jsonb_typeof((data -> 'colorHex')) = 'string'
    and valuto_private.json_size((data -> 'colorHex')) = '7'::jsonb
    and ((data -> 'colorHex') #>> '{}') ~ ('(?p)\A(?:' || ('"^#[0-9A-Fa-f]{6}$"'::jsonb #>> '{}') || ')\Z')
    and jsonb_typeof((data -> 'isDefault')) = 'boolean'
    and (data -> 'isDefault') = 'false'::jsonb));
$$;

create function valuto_private.is_valid_budget(data jsonb) returns jsonb
language sql stable set search_path = ''
as $$
  select to_jsonb(((valuto_private.json_keys(data)) @> (jsonb_build_array('"id"'::jsonb, '"ownerId"'::jsonb, '"spaceType"'::jsonb, '"month"'::jsonb, '"year"'::jsonb, '"amount"'::jsonb))
    and (valuto_private.json_keys(data)) <@ (jsonb_build_array('"id"'::jsonb, '"ownerId"'::jsonb, '"spaceType"'::jsonb, '"month"'::jsonb, '"year"'::jsonb, '"amount"'::jsonb))
    and (valuto_private.is_valid_budget_id((data -> 'id')) = 'true'::jsonb)
    and (valuto_private.is_valid_id((data -> 'ownerId')) = 'true'::jsonb)
    and (data -> 'ownerId') = valuto_private.actor()
    and (data -> 'spaceType') = '"PERSONAL"'::jsonb
    and jsonb_typeof((data -> 'month')) = 'number' and ((data -> 'month') #>> '{}') ~ '^-?[0-9]+$'
    and valuto_private.json_number((data -> 'month')) >= valuto_private.json_number('1'::jsonb)
    and valuto_private.json_number((data -> 'month')) <= valuto_private.json_number('12'::jsonb)
    and jsonb_typeof((data -> 'year')) = 'number' and ((data -> 'year') #>> '{}') ~ '^-?[0-9]+$'
    and valuto_private.json_number((data -> 'year')) >= valuto_private.json_number('2000'::jsonb)
    and valuto_private.json_number((data -> 'year')) <= valuto_private.json_number('2100'::jsonb)
    and jsonb_typeof((data -> 'amount')) = 'number'
    and valuto_private.json_number((data -> 'amount')) > valuto_private.json_number('0'::jsonb)
    and valuto_private.json_number((data -> 'amount')) <= valuto_private.json_number('10000000'::jsonb)));
$$;

create function valuto_private.is_valid_expense(data jsonb) returns jsonb
language sql stable set search_path = ''
as $$
  select to_jsonb(((valuto_private.json_keys(data)) @> (jsonb_build_array('"id"'::jsonb, '"spaceType"'::jsonb, '"familyId"'::jsonb, '"userId"'::jsonb, '"userName"'::jsonb, '"userEmoji"'::jsonb, '"categoryId"'::jsonb, '"categoryName"'::jsonb, '"categoryEmoji"'::jsonb, '"amount"'::jsonb, '"note"'::jsonb, '"month"'::jsonb, '"year"'::jsonb, '"createdAt"'::jsonb))
    and (valuto_private.json_keys(data)) <@ (jsonb_build_array('"id"'::jsonb, '"spaceType"'::jsonb, '"familyId"'::jsonb, '"userId"'::jsonb, '"userName"'::jsonb, '"userEmoji"'::jsonb, '"categoryId"'::jsonb, '"categoryName"'::jsonb, '"categoryEmoji"'::jsonb, '"amount"'::jsonb, '"note"'::jsonb, '"month"'::jsonb, '"year"'::jsonb, '"createdAt"'::jsonb, '"spentAt"'::jsonb, '"paymentMethod"'::jsonb))
    and (valuto_private.is_valid_id((data -> 'id')) = 'true'::jsonb)
    and ((data -> 'spaceType') = '"PERSONAL"'::jsonb
      or (data -> 'spaceType') = '"FAMILY"'::jsonb)
    and (valuto_private.is_valid_optional_id((data -> 'familyId')) = 'true'::jsonb)
    and (valuto_private.is_valid_id((data -> 'userId')) = 'true'::jsonb)
    and (data -> 'userId') = valuto_private.actor()
    and jsonb_typeof((data -> 'userName')) = 'string'
    and valuto_private.json_number(valuto_private.json_size((data -> 'userName'))) >= valuto_private.json_number('1'::jsonb)
    and valuto_private.json_number(valuto_private.json_size((data -> 'userName'))) <= valuto_private.json_number('100'::jsonb)
    and jsonb_typeof((data -> 'userEmoji')) = 'string'
    and valuto_private.json_number(valuto_private.json_size((data -> 'userEmoji'))) >= valuto_private.json_number('1'::jsonb)
    and valuto_private.json_number(valuto_private.json_size((data -> 'userEmoji'))) <= valuto_private.json_number('16'::jsonb)
    and (valuto_private.is_valid_id((data -> 'categoryId')) = 'true'::jsonb)
    and jsonb_typeof((data -> 'categoryName')) = 'string'
    and valuto_private.json_number(valuto_private.json_size((data -> 'categoryName'))) >= valuto_private.json_number('1'::jsonb)
    and valuto_private.json_number(valuto_private.json_size((data -> 'categoryName'))) <= valuto_private.json_number('30'::jsonb)
    and jsonb_typeof((data -> 'categoryEmoji')) = 'string'
    and valuto_private.json_number(valuto_private.json_size((data -> 'categoryEmoji'))) >= valuto_private.json_number('1'::jsonb)
    and valuto_private.json_number(valuto_private.json_size((data -> 'categoryEmoji'))) <= valuto_private.json_number('16'::jsonb)
    and jsonb_typeof((data -> 'amount')) = 'number'
    and valuto_private.json_number((data -> 'amount')) > valuto_private.json_number('0'::jsonb)
    and valuto_private.json_number((data -> 'amount')) <= valuto_private.json_number('999999'::jsonb)
    and jsonb_typeof((data -> 'note')) = 'string'
    and valuto_private.json_number(valuto_private.json_size((data -> 'note'))) <= valuto_private.json_number('100'::jsonb)
    and jsonb_typeof((data -> 'month')) = 'number' and ((data -> 'month') #>> '{}') ~ '^-?[0-9]+$'
    and valuto_private.json_number((data -> 'month')) >= valuto_private.json_number('1'::jsonb)
    and valuto_private.json_number((data -> 'month')) <= valuto_private.json_number('12'::jsonb)
    and jsonb_typeof((data -> 'year')) = 'number' and ((data -> 'year') #>> '{}') ~ '^-?[0-9]+$'
    and valuto_private.json_number((data -> 'year')) >= valuto_private.json_number('2000'::jsonb)
    and valuto_private.json_number((data -> 'year')) <= valuto_private.json_number('2100'::jsonb)
    and (valuto_private.is_timestamp((data -> 'createdAt')) = 'true'::jsonb)
    and (not (valuto_private.json_contains(data, '"spentAt"'::jsonb) = 'true'::jsonb)
      or (jsonb_typeof((data -> 'spentAt')) = 'number'
        and valuto_private.json_number((data -> 'spentAt')) > valuto_private.json_number('0'::jsonb)
        and valuto_private.json_number((data -> 'spentAt')) <= valuto_private.json_number('4102444800000'::jsonb)))
    and (not (valuto_private.json_contains(data, '"paymentMethod"'::jsonb) = 'true'::jsonb)
      or (jsonb_typeof((data -> 'paymentMethod')) = 'string'
        and (valuto_private.json_contains(jsonb_build_array('"UPI"'::jsonb, '"CASH"'::jsonb, '"CARD"'::jsonb, '"BANK"'::jsonb), (data -> 'paymentMethod')) = 'true'::jsonb)))));
$$;

create function valuto_private.is_valid_occurrence_key_list(items jsonb) returns jsonb
language sql stable set search_path = ''
as $$
  select to_jsonb((jsonb_typeof(items) = 'array'
    and valuto_private.json_number(valuto_private.json_size(items)) <= valuto_private.json_number('60'::jsonb)
    and (valuto_private.json_size(items) = '0'::jsonb
      or (jsonb_typeof((items -> 0)) = 'string'
        and valuto_private.json_number(valuto_private.json_size((items -> 0))) >= valuto_private.json_number('1'::jsonb)
        and valuto_private.json_number(valuto_private.json_size((items -> 0))) <= valuto_private.json_number('20'::jsonb)))));
$$;

create function valuto_private.is_valid_reminder(data jsonb) returns jsonb
language sql stable set search_path = ''
as $$
  select to_jsonb(((valuto_private.json_keys(data)) @> (jsonb_build_array('"id"'::jsonb, '"title"'::jsonb, '"amount"'::jsonb, '"dueDay"'::jsonb, '"frequency"'::jsonb, '"categoryName"'::jsonb, '"categoryEmoji"'::jsonb, '"note"'::jsonb, '"lastPaidMonth"'::jsonb, '"createdAt"'::jsonb))
    and (valuto_private.json_keys(data)) <@ (jsonb_build_array('"id"'::jsonb, '"title"'::jsonb, '"amount"'::jsonb, '"dueDay"'::jsonb, '"frequency"'::jsonb, '"categoryName"'::jsonb, '"categoryEmoji"'::jsonb, '"note"'::jsonb, '"lastPaidMonth"'::jsonb, '"createdAt"'::jsonb, '"dueDate"'::jsonb, '"paidOccurrenceKeys"'::jsonb, '"skippedOccurrenceKeys"'::jsonb, '"completed"'::jsonb))
    and (valuto_private.is_valid_id((data -> 'id')) = 'true'::jsonb)
    and jsonb_typeof((data -> 'title')) = 'string'
    and valuto_private.json_number(valuto_private.json_size((data -> 'title'))) >= valuto_private.json_number('1'::jsonb)
    and valuto_private.json_number(valuto_private.json_size((data -> 'title'))) <= valuto_private.json_number('40'::jsonb)
    and jsonb_typeof((data -> 'amount')) = 'number'
    and valuto_private.json_number((data -> 'amount')) > valuto_private.json_number('0'::jsonb)
    and valuto_private.json_number((data -> 'amount')) <= valuto_private.json_number('10000000'::jsonb)
    and jsonb_typeof((data -> 'dueDay')) = 'number' and ((data -> 'dueDay') #>> '{}') ~ '^-?[0-9]+$'
    and valuto_private.json_number((data -> 'dueDay')) >= valuto_private.json_number('1'::jsonb)
    and valuto_private.json_number((data -> 'dueDay')) <= valuto_private.json_number('31'::jsonb)
    and ((data -> 'frequency') = '"MONTHLY"'::jsonb
      or (data -> 'frequency') = '"WEEKLY"'::jsonb
      or (data -> 'frequency') = '"ONCE"'::jsonb)
    and jsonb_typeof((data -> 'categoryName')) = 'string'
    and valuto_private.json_number(valuto_private.json_size((data -> 'categoryName'))) >= valuto_private.json_number('1'::jsonb)
    and valuto_private.json_number(valuto_private.json_size((data -> 'categoryName'))) <= valuto_private.json_number('30'::jsonb)
    and jsonb_typeof((data -> 'categoryEmoji')) = 'string'
    and valuto_private.json_number(valuto_private.json_size((data -> 'categoryEmoji'))) >= valuto_private.json_number('1'::jsonb)
    and valuto_private.json_number(valuto_private.json_size((data -> 'categoryEmoji'))) <= valuto_private.json_number('16'::jsonb)
    and jsonb_typeof((data -> 'note')) = 'string'
    and valuto_private.json_number(valuto_private.json_size((data -> 'note'))) <= valuto_private.json_number('100'::jsonb)
    and jsonb_typeof((data -> 'lastPaidMonth')) = 'string'
    and valuto_private.json_number(valuto_private.json_size((data -> 'lastPaidMonth'))) <= valuto_private.json_number('10'::jsonb)
    and ((data -> 'lastPaidMonth') #>> '{}') ~ ('(?p)\A(?:' || ('"^(([1-9]|1[0-2])-[0-9]{4})?$"'::jsonb #>> '{}') || ')\Z')
    and (not (valuto_private.json_contains(data, '"dueDate"'::jsonb) = 'true'::jsonb)
      or (jsonb_typeof((data -> 'dueDate')) = 'string'
        and valuto_private.json_number(valuto_private.json_size((data -> 'dueDate'))) <= valuto_private.json_number('10'::jsonb)
        and ((data -> 'dueDate') #>> '{}') ~ ('(?p)\A(?:' || ('"^([0-9]{4}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01]))?$"'::jsonb #>> '{}') || ')\Z')))
    and (not (valuto_private.json_contains(data, '"paidOccurrenceKeys"'::jsonb) = 'true'::jsonb)
      or (valuto_private.is_valid_occurrence_key_list((data -> 'paidOccurrenceKeys')) = 'true'::jsonb))
    and (not (valuto_private.json_contains(data, '"skippedOccurrenceKeys"'::jsonb) = 'true'::jsonb)
      or (valuto_private.is_valid_occurrence_key_list((data -> 'skippedOccurrenceKeys')) = 'true'::jsonb))
    and (not (valuto_private.json_contains(data, '"completed"'::jsonb) = 'true'::jsonb)
      or jsonb_typeof((data -> 'completed')) = 'boolean')
    and (valuto_private.is_timestamp((data -> 'createdAt')) = 'true'::jsonb)));
$$;

create function valuto_private.is_valid_plan(data jsonb) returns jsonb
language sql stable set search_path = ''
as $$
  select to_jsonb(((valuto_private.json_keys(data)) @> (jsonb_build_array('"id"'::jsonb, '"title"'::jsonb, '"targetAmount"'::jsonb, '"savedAmount"'::jsonb, '"monthlySave"'::jsonb, '"priority"'::jsonb, '"targetDate"'::jsonb, '"categoryName"'::jsonb, '"categoryEmoji"'::jsonb, '"note"'::jsonb, '"purchased"'::jsonb, '"createdAt"'::jsonb))
    and (valuto_private.json_keys(data)) <@ (jsonb_build_array('"id"'::jsonb, '"title"'::jsonb, '"targetAmount"'::jsonb, '"savedAmount"'::jsonb, '"monthlySave"'::jsonb, '"priority"'::jsonb, '"targetDate"'::jsonb, '"categoryName"'::jsonb, '"categoryEmoji"'::jsonb, '"note"'::jsonb, '"purchased"'::jsonb, '"createdAt"'::jsonb))
    and (valuto_private.is_valid_id((data -> 'id')) = 'true'::jsonb)
    and jsonb_typeof((data -> 'title')) = 'string'
    and valuto_private.json_number(valuto_private.json_size((data -> 'title'))) >= valuto_private.json_number('1'::jsonb)
    and valuto_private.json_number(valuto_private.json_size((data -> 'title'))) <= valuto_private.json_number('40'::jsonb)
    and jsonb_typeof((data -> 'targetAmount')) = 'number'
    and valuto_private.json_number((data -> 'targetAmount')) > valuto_private.json_number('0'::jsonb)
    and valuto_private.json_number((data -> 'targetAmount')) <= valuto_private.json_number('100000000'::jsonb)
    and jsonb_typeof((data -> 'savedAmount')) = 'number'
    and valuto_private.json_number((data -> 'savedAmount')) >= valuto_private.json_number('0'::jsonb)
    and valuto_private.json_number((data -> 'savedAmount')) <= valuto_private.json_number('100000000'::jsonb)
    and jsonb_typeof((data -> 'monthlySave')) = 'number'
    and valuto_private.json_number((data -> 'monthlySave')) >= valuto_private.json_number('0'::jsonb)
    and valuto_private.json_number((data -> 'monthlySave')) <= valuto_private.json_number('10000000'::jsonb)
    and ((data -> 'priority') = '"HIGH"'::jsonb
      or (data -> 'priority') = '"MEDIUM"'::jsonb
      or (data -> 'priority') = '"LOW"'::jsonb)
    and jsonb_typeof((data -> 'targetDate')) = 'string'
    and valuto_private.json_number(valuto_private.json_size((data -> 'targetDate'))) <= valuto_private.json_number('7'::jsonb)
    and ((data -> 'targetDate') #>> '{}') ~ ('(?p)\A(?:' || ('"^([0-9]{4}-(0[1-9]|1[0-2]))?$"'::jsonb #>> '{}') || ')\Z')
    and jsonb_typeof((data -> 'categoryName')) = 'string'
    and valuto_private.json_number(valuto_private.json_size((data -> 'categoryName'))) >= valuto_private.json_number('1'::jsonb)
    and valuto_private.json_number(valuto_private.json_size((data -> 'categoryName'))) <= valuto_private.json_number('30'::jsonb)
    and jsonb_typeof((data -> 'categoryEmoji')) = 'string'
    and valuto_private.json_number(valuto_private.json_size((data -> 'categoryEmoji'))) >= valuto_private.json_number('1'::jsonb)
    and valuto_private.json_number(valuto_private.json_size((data -> 'categoryEmoji'))) <= valuto_private.json_number('16'::jsonb)
    and jsonb_typeof((data -> 'note')) = 'string'
    and valuto_private.json_number(valuto_private.json_size((data -> 'note'))) <= valuto_private.json_number('100'::jsonb)
    and jsonb_typeof((data -> 'purchased')) = 'boolean'
    and (valuto_private.is_timestamp((data -> 'createdAt')) = 'true'::jsonb)));
$$;

create function valuto_private.is_valid_income(data jsonb) returns jsonb
language sql stable set search_path = ''
as $$
  select to_jsonb(((valuto_private.json_keys(data)) @> (jsonb_build_array('"id"'::jsonb, '"title"'::jsonb, '"amount"'::jsonb, '"source"'::jsonb, '"month"'::jsonb, '"year"'::jsonb, '"receivedAt"'::jsonb, '"note"'::jsonb, '"createdAt"'::jsonb))
    and (valuto_private.json_keys(data)) <@ (jsonb_build_array('"id"'::jsonb, '"title"'::jsonb, '"amount"'::jsonb, '"source"'::jsonb, '"month"'::jsonb, '"year"'::jsonb, '"receivedAt"'::jsonb, '"note"'::jsonb, '"createdAt"'::jsonb))
    and (valuto_private.is_valid_id((data -> 'id')) = 'true'::jsonb)
    and jsonb_typeof((data -> 'title')) = 'string'
    and valuto_private.json_number(valuto_private.json_size((data -> 'title'))) >= valuto_private.json_number('1'::jsonb)
    and valuto_private.json_number(valuto_private.json_size((data -> 'title'))) <= valuto_private.json_number('40'::jsonb)
    and jsonb_typeof((data -> 'amount')) = 'number'
    and valuto_private.json_number((data -> 'amount')) > valuto_private.json_number('0'::jsonb)
    and valuto_private.json_number((data -> 'amount')) <= valuto_private.json_number('100000000'::jsonb)
    and ((data -> 'source') = '"SALARY"'::jsonb
      or (data -> 'source') = '"FREELANCE"'::jsonb
      or (data -> 'source') = '"BUSINESS"'::jsonb
      or (data -> 'source') = '"REFUND"'::jsonb
      or (data -> 'source') = '"GIFT"'::jsonb
      or (data -> 'source') = '"OTHER"'::jsonb)
    and jsonb_typeof((data -> 'month')) = 'number' and ((data -> 'month') #>> '{}') ~ '^-?[0-9]+$'
    and valuto_private.json_number((data -> 'month')) >= valuto_private.json_number('1'::jsonb)
    and valuto_private.json_number((data -> 'month')) <= valuto_private.json_number('12'::jsonb)
    and jsonb_typeof((data -> 'year')) = 'number' and ((data -> 'year') #>> '{}') ~ '^-?[0-9]+$'
    and valuto_private.json_number((data -> 'year')) >= valuto_private.json_number('2000'::jsonb)
    and valuto_private.json_number((data -> 'year')) <= valuto_private.json_number('2100'::jsonb)
    and jsonb_typeof((data -> 'receivedAt')) = 'number'
    and valuto_private.json_number((data -> 'receivedAt')) > valuto_private.json_number('0'::jsonb)
    and valuto_private.json_number((data -> 'receivedAt')) <= valuto_private.json_number('4102444800000'::jsonb)
    and jsonb_typeof((data -> 'note')) = 'string'
    and valuto_private.json_number(valuto_private.json_size((data -> 'note'))) <= valuto_private.json_number('100'::jsonb)
    and (valuto_private.is_timestamp((data -> 'createdAt')) = 'true'::jsonb)));
$$;

create function valuto_private.is_valid_category_budget(data jsonb) returns jsonb
language sql stable set search_path = ''
as $$
  select to_jsonb(((valuto_private.json_keys(data)) @> (jsonb_build_array('"id"'::jsonb, '"categoryName"'::jsonb, '"limit"'::jsonb))
    and (valuto_private.json_keys(data)) <@ (jsonb_build_array('"id"'::jsonb, '"categoryName"'::jsonb, '"limit"'::jsonb))
    and (valuto_private.is_valid_id((data -> 'id')) = 'true'::jsonb)
    and jsonb_typeof((data -> 'categoryName')) = 'string'
    and valuto_private.json_number(valuto_private.json_size((data -> 'categoryName'))) >= valuto_private.json_number('1'::jsonb)
    and valuto_private.json_number(valuto_private.json_size((data -> 'categoryName'))) <= valuto_private.json_number('30'::jsonb)
    and jsonb_typeof((data -> 'limit')) = 'number'
    and valuto_private.json_number((data -> 'limit')) > valuto_private.json_number('0'::jsonb)
    and valuto_private.json_number((data -> 'limit')) <= valuto_private.json_number('10000000'::jsonb)));
$$;

create function valuto_private.is_valid_split_participant(p jsonb) returns jsonb
language sql stable set search_path = ''
as $$
  select to_jsonb((jsonb_typeof(p) = 'object'
    and (valuto_private.json_keys(p)) @> (jsonb_build_array('"name"'::jsonb, '"share"'::jsonb, '"settled"'::jsonb))
    and (valuto_private.json_keys(p)) <@ (jsonb_build_array('"name"'::jsonb, '"share"'::jsonb, '"settled"'::jsonb))
    and jsonb_typeof((p -> 'name')) = 'string'
    and valuto_private.json_number(valuto_private.json_size((p -> 'name'))) >= valuto_private.json_number('1'::jsonb)
    and valuto_private.json_number(valuto_private.json_size((p -> 'name'))) <= valuto_private.json_number('30'::jsonb)
    and jsonb_typeof((p -> 'share')) = 'number'
    and valuto_private.json_number((p -> 'share')) >= valuto_private.json_number('0'::jsonb)
    and valuto_private.json_number((p -> 'share')) <= valuto_private.json_number('10000000'::jsonb)
    and jsonb_typeof((p -> 'settled')) = 'boolean'));
$$;

create function valuto_private.is_valid_split(data jsonb) returns jsonb
language sql stable set search_path = ''
as $$
  select to_jsonb(((valuto_private.json_keys(data)) @> (jsonb_build_array('"id"'::jsonb, '"title"'::jsonb, '"totalAmount"'::jsonb, '"paidBy"'::jsonb, '"participants"'::jsonb, '"createdAt"'::jsonb))
    and (valuto_private.json_keys(data)) <@ (jsonb_build_array('"id"'::jsonb, '"title"'::jsonb, '"totalAmount"'::jsonb, '"paidBy"'::jsonb, '"participants"'::jsonb, '"createdAt"'::jsonb))
    and (valuto_private.is_valid_id((data -> 'id')) = 'true'::jsonb)
    and jsonb_typeof((data -> 'title')) = 'string'
    and valuto_private.json_number(valuto_private.json_size((data -> 'title'))) >= valuto_private.json_number('1'::jsonb)
    and valuto_private.json_number(valuto_private.json_size((data -> 'title'))) <= valuto_private.json_number('40'::jsonb)
    and jsonb_typeof((data -> 'totalAmount')) = 'number'
    and valuto_private.json_number((data -> 'totalAmount')) > valuto_private.json_number('0'::jsonb)
    and valuto_private.json_number((data -> 'totalAmount')) <= valuto_private.json_number('10000000'::jsonb)
    and jsonb_typeof((data -> 'paidBy')) = 'string'
    and valuto_private.json_number(valuto_private.json_size((data -> 'paidBy'))) >= valuto_private.json_number('1'::jsonb)
    and valuto_private.json_number(valuto_private.json_size((data -> 'paidBy'))) <= valuto_private.json_number('30'::jsonb)
    and jsonb_typeof((data -> 'participants')) = 'array'
    and valuto_private.json_number(valuto_private.json_size((data -> 'participants'))) >= valuto_private.json_number('1'::jsonb)
    and valuto_private.json_number(valuto_private.json_size((data -> 'participants'))) <= valuto_private.json_number('20'::jsonb)
    and (valuto_private.is_valid_split_participant(((data -> 'participants') -> 0)) = 'true'::jsonb)
    and (valuto_private.is_timestamp((data -> 'createdAt')) = 'true'::jsonb)));
$$;

create function valuto_private.is_valid_vault_activity_item(item jsonb) returns jsonb
language sql stable set search_path = ''
as $$
  select to_jsonb((jsonb_typeof(item) = 'object'
    and (valuto_private.json_keys(item)) @> (jsonb_build_array('"id"'::jsonb, '"type"'::jsonb, '"amount"'::jsonb, '"note"'::jsonb, '"createdAt"'::jsonb))
    and (valuto_private.json_keys(item)) <@ (jsonb_build_array('"id"'::jsonb, '"type"'::jsonb, '"amount"'::jsonb, '"note"'::jsonb, '"createdAt"'::jsonb))
    and (valuto_private.is_valid_id((item -> 'id')) = 'true'::jsonb)
    and ((item -> 'type') = '"DEPOSIT"'::jsonb
      or (item -> 'type') = '"WITHDRAW"'::jsonb)
    and jsonb_typeof((item -> 'amount')) = 'number'
    and valuto_private.json_number((item -> 'amount')) > valuto_private.json_number('0'::jsonb)
    and valuto_private.json_number((item -> 'amount')) <= valuto_private.json_number('100000000'::jsonb)
    and jsonb_typeof((item -> 'note')) = 'string'
    and valuto_private.json_number(valuto_private.json_size((item -> 'note'))) <= valuto_private.json_number('60'::jsonb)
    and jsonb_typeof((item -> 'createdAt')) = 'number'
    and valuto_private.json_number((item -> 'createdAt')) > valuto_private.json_number('0'::jsonb)
    and valuto_private.json_number((item -> 'createdAt')) <= valuto_private.json_number('4102444800000'::jsonb)));
$$;

create function valuto_private.is_valid_vault(data jsonb) returns jsonb
language sql stable set search_path = ''
as $$
  select to_jsonb(((valuto_private.json_keys(data)) @> (jsonb_build_array('"id"'::jsonb, '"title"'::jsonb, '"targetAmount"'::jsonb, '"currentAmount"'::jsonb, '"monthlyTarget"'::jsonb, '"categoryEmoji"'::jsonb, '"accentColor"'::jsonb, '"spaceType"'::jsonb, '"targetDate"'::jsonb, '"locked"'::jsonb, '"note"'::jsonb, '"recentActivity"'::jsonb, '"createdAt"'::jsonb))
    and (valuto_private.json_keys(data)) <@ (jsonb_build_array('"id"'::jsonb, '"title"'::jsonb, '"targetAmount"'::jsonb, '"currentAmount"'::jsonb, '"monthlyTarget"'::jsonb, '"categoryEmoji"'::jsonb, '"accentColor"'::jsonb, '"spaceType"'::jsonb, '"targetDate"'::jsonb, '"locked"'::jsonb, '"note"'::jsonb, '"recentActivity"'::jsonb, '"createdAt"'::jsonb))
    and (valuto_private.is_valid_id((data -> 'id')) = 'true'::jsonb)
    and jsonb_typeof((data -> 'title')) = 'string'
    and valuto_private.json_number(valuto_private.json_size((data -> 'title'))) >= valuto_private.json_number('1'::jsonb)
    and valuto_private.json_number(valuto_private.json_size((data -> 'title'))) <= valuto_private.json_number('40'::jsonb)
    and jsonb_typeof((data -> 'targetAmount')) = 'number'
    and valuto_private.json_number((data -> 'targetAmount')) > valuto_private.json_number('0'::jsonb)
    and valuto_private.json_number((data -> 'targetAmount')) <= valuto_private.json_number('100000000'::jsonb)
    and jsonb_typeof((data -> 'currentAmount')) = 'number'
    and valuto_private.json_number((data -> 'currentAmount')) >= valuto_private.json_number('0'::jsonb)
    and valuto_private.json_number((data -> 'currentAmount')) <= valuto_private.json_number('100000000'::jsonb)
    and jsonb_typeof((data -> 'monthlyTarget')) = 'number'
    and valuto_private.json_number((data -> 'monthlyTarget')) >= valuto_private.json_number('0'::jsonb)
    and valuto_private.json_number((data -> 'monthlyTarget')) <= valuto_private.json_number('10000000'::jsonb)
    and jsonb_typeof((data -> 'categoryEmoji')) = 'string'
    and valuto_private.json_number(valuto_private.json_size((data -> 'categoryEmoji'))) >= valuto_private.json_number('1'::jsonb)
    and valuto_private.json_number(valuto_private.json_size((data -> 'categoryEmoji'))) <= valuto_private.json_number('16'::jsonb)
    and jsonb_typeof((data -> 'accentColor')) = 'string'
    and valuto_private.json_size((data -> 'accentColor')) = '7'::jsonb
    and ((data -> 'accentColor') #>> '{}') ~ ('(?p)\A(?:' || ('"^#[0-9A-Fa-f]{6}$"'::jsonb #>> '{}') || ')\Z')
    and ((data -> 'spaceType') = '"PERSONAL"'::jsonb
      or (data -> 'spaceType') = '"FAMILY"'::jsonb)
    and jsonb_typeof((data -> 'targetDate')) = 'string'
    and valuto_private.json_number(valuto_private.json_size((data -> 'targetDate'))) <= valuto_private.json_number('7'::jsonb)
    and ((data -> 'targetDate') #>> '{}') ~ ('(?p)\A(?:' || ('"^([0-9]{4}-(0[1-9]|1[0-2]))?$"'::jsonb #>> '{}') || ')\Z')
    and jsonb_typeof((data -> 'locked')) = 'boolean'
    and jsonb_typeof((data -> 'note')) = 'string'
    and valuto_private.json_number(valuto_private.json_size((data -> 'note'))) <= valuto_private.json_number('100'::jsonb)
    and jsonb_typeof((data -> 'recentActivity')) = 'array'
    and valuto_private.json_number(valuto_private.json_size((data -> 'recentActivity'))) <= valuto_private.json_number('15'::jsonb)
    and (valuto_private.json_size((data -> 'recentActivity')) = '0'::jsonb
      or (valuto_private.is_valid_vault_activity_item(((data -> 'recentActivity') -> 0)) = 'true'::jsonb))
    and (valuto_private.is_timestamp((data -> 'createdAt')) = 'true'::jsonb)));
$$;

create function valuto_private.is_valid_net_worth_item(data jsonb) returns jsonb
language sql stable set search_path = ''
as $$
  select to_jsonb(((valuto_private.json_keys(data)) @> (jsonb_build_array('"id"'::jsonb, '"kind"'::jsonb, '"category"'::jsonb, '"title"'::jsonb, '"amount"'::jsonb, '"institution"'::jsonb, '"note"'::jsonb, '"createdAt"'::jsonb, '"updatedAt"'::jsonb))
    and (valuto_private.json_keys(data)) <@ (jsonb_build_array('"id"'::jsonb, '"kind"'::jsonb, '"category"'::jsonb, '"title"'::jsonb, '"amount"'::jsonb, '"institution"'::jsonb, '"note"'::jsonb, '"createdAt"'::jsonb, '"updatedAt"'::jsonb))
    and (valuto_private.is_valid_id((data -> 'id')) = 'true'::jsonb)
    and ((data -> 'kind') = '"ASSET"'::jsonb
      or (data -> 'kind') = '"LIABILITY"'::jsonb)
    and jsonb_typeof((data -> 'category')) = 'string'
    and (valuto_private.json_contains(jsonb_build_array('"CASH_BANK"'::jsonb, '"INVESTMENTS"'::jsonb, '"SAVINGS_VAULTS"'::jsonb, '"PROPERTY"'::jsonb, '"GOLD_OTHER"'::jsonb, '"HOME_LOAN"'::jsonb, '"CAR_LOAN"'::jsonb, '"PERSONAL_LOAN"'::jsonb, '"CREDIT_CARD"'::jsonb, '"OTHER_DEBT"'::jsonb), (data -> 'category')) = 'true'::jsonb)
    and jsonb_typeof((data -> 'title')) = 'string'
    and valuto_private.json_number(valuto_private.json_size((data -> 'title'))) >= valuto_private.json_number('1'::jsonb)
    and valuto_private.json_number(valuto_private.json_size((data -> 'title'))) <= valuto_private.json_number('40'::jsonb)
    and jsonb_typeof((data -> 'amount')) = 'number'
    and valuto_private.json_number((data -> 'amount')) >= valuto_private.json_number('0'::jsonb)
    and valuto_private.json_number((data -> 'amount')) <= valuto_private.json_number('1000000000'::jsonb)
    and jsonb_typeof((data -> 'institution')) = 'string'
    and valuto_private.json_number(valuto_private.json_size((data -> 'institution'))) <= valuto_private.json_number('40'::jsonb)
    and jsonb_typeof((data -> 'note')) = 'string'
    and valuto_private.json_number(valuto_private.json_size((data -> 'note'))) <= valuto_private.json_number('60'::jsonb)
    and (valuto_private.is_timestamp((data -> 'createdAt')) = 'true'::jsonb)
    and (valuto_private.is_timestamp((data -> 'updatedAt')) = 'true'::jsonb)));
$$;

create function valuto_private.is_valid_expense_template(data jsonb) returns jsonb
language sql stable set search_path = ''
as $$
  select to_jsonb(((valuto_private.json_keys(data)) @> (jsonb_build_array('"id"'::jsonb, '"label"'::jsonb, '"categoryId"'::jsonb, '"categoryName"'::jsonb, '"categoryEmoji"'::jsonb, '"amount"'::jsonb, '"note"'::jsonb, '"paymentMethod"'::jsonb, '"createdAt"'::jsonb))
    and (valuto_private.json_keys(data)) <@ (jsonb_build_array('"id"'::jsonb, '"label"'::jsonb, '"categoryId"'::jsonb, '"categoryName"'::jsonb, '"categoryEmoji"'::jsonb, '"amount"'::jsonb, '"note"'::jsonb, '"paymentMethod"'::jsonb, '"createdAt"'::jsonb))
    and (valuto_private.is_valid_id((data -> 'id')) = 'true'::jsonb)
    and jsonb_typeof((data -> 'label')) = 'string'
    and valuto_private.json_number(valuto_private.json_size((data -> 'label'))) >= valuto_private.json_number('1'::jsonb)
    and valuto_private.json_number(valuto_private.json_size((data -> 'label'))) <= valuto_private.json_number('32'::jsonb)
    and (valuto_private.is_valid_id((data -> 'categoryId')) = 'true'::jsonb)
    and jsonb_typeof((data -> 'categoryName')) = 'string'
    and valuto_private.json_number(valuto_private.json_size((data -> 'categoryName'))) >= valuto_private.json_number('1'::jsonb)
    and valuto_private.json_number(valuto_private.json_size((data -> 'categoryName'))) <= valuto_private.json_number('30'::jsonb)
    and jsonb_typeof((data -> 'categoryEmoji')) = 'string'
    and valuto_private.json_number(valuto_private.json_size((data -> 'categoryEmoji'))) >= valuto_private.json_number('1'::jsonb)
    and valuto_private.json_number(valuto_private.json_size((data -> 'categoryEmoji'))) <= valuto_private.json_number('16'::jsonb)
    and jsonb_typeof((data -> 'amount')) = 'number'
    and valuto_private.json_number((data -> 'amount')) > valuto_private.json_number('0'::jsonb)
    and valuto_private.json_number((data -> 'amount')) <= valuto_private.json_number('999999'::jsonb)
    and jsonb_typeof((data -> 'note')) = 'string'
    and valuto_private.json_number(valuto_private.json_size((data -> 'note'))) <= valuto_private.json_number('100'::jsonb)
    and jsonb_typeof((data -> 'paymentMethod')) = 'string'
    and (valuto_private.json_contains(jsonb_build_array('"UPI"'::jsonb, '"CASH"'::jsonb, '"CARD"'::jsonb, '"BANK"'::jsonb), (data -> 'paymentMethod')) = 'true'::jsonb)
    and (valuto_private.is_timestamp((data -> 'createdAt')) = 'true'::jsonb)));
$$;

create function valuto_private.is_valid_trip_item(item jsonb) returns jsonb
language sql stable set search_path = ''
as $$
  select to_jsonb((jsonb_typeof(item) = 'object'
    and (valuto_private.json_keys(item)) @> (jsonb_build_array('"id"'::jsonb, '"title"'::jsonb, '"amount"'::jsonb, '"categoryName"'::jsonb, '"date"'::jsonb))
    and (valuto_private.json_keys(item)) <@ (jsonb_build_array('"id"'::jsonb, '"title"'::jsonb, '"amount"'::jsonb, '"categoryName"'::jsonb, '"date"'::jsonb))
    and (valuto_private.is_valid_id((item -> 'id')) = 'true'::jsonb)
    and jsonb_typeof((item -> 'title')) = 'string'
    and valuto_private.json_number(valuto_private.json_size((item -> 'title'))) >= valuto_private.json_number('1'::jsonb)
    and valuto_private.json_number(valuto_private.json_size((item -> 'title'))) <= valuto_private.json_number('40'::jsonb)
    and jsonb_typeof((item -> 'amount')) = 'number'
    and valuto_private.json_number((item -> 'amount')) > valuto_private.json_number('0'::jsonb)
    and valuto_private.json_number((item -> 'amount')) <= valuto_private.json_number('10000000'::jsonb)
    and jsonb_typeof((item -> 'categoryName')) = 'string'
    and valuto_private.json_number(valuto_private.json_size((item -> 'categoryName'))) >= valuto_private.json_number('1'::jsonb)
    and valuto_private.json_number(valuto_private.json_size((item -> 'categoryName'))) <= valuto_private.json_number('30'::jsonb)
    and jsonb_typeof((item -> 'date')) = 'number'
    and valuto_private.json_number((item -> 'date')) > valuto_private.json_number('0'::jsonb)
    and valuto_private.json_number((item -> 'date')) <= valuto_private.json_number('4102444800000'::jsonb)));
$$;

create function valuto_private.is_valid_trip_budget(data jsonb) returns jsonb
language sql stable set search_path = ''
as $$
  select to_jsonb(((valuto_private.json_keys(data)) @> (jsonb_build_array('"id"'::jsonb, '"title"'::jsonb, '"budget"'::jsonb, '"startDate"'::jsonb, '"endDate"'::jsonb, '"emoji"'::jsonb, '"accentColor"'::jsonb, '"note"'::jsonb, '"items"'::jsonb, '"createdAt"'::jsonb))
    and (valuto_private.json_keys(data)) <@ (jsonb_build_array('"id"'::jsonb, '"title"'::jsonb, '"budget"'::jsonb, '"startDate"'::jsonb, '"endDate"'::jsonb, '"emoji"'::jsonb, '"accentColor"'::jsonb, '"note"'::jsonb, '"items"'::jsonb, '"createdAt"'::jsonb))
    and (valuto_private.is_valid_id((data -> 'id')) = 'true'::jsonb)
    and jsonb_typeof((data -> 'title')) = 'string'
    and valuto_private.json_number(valuto_private.json_size((data -> 'title'))) >= valuto_private.json_number('1'::jsonb)
    and valuto_private.json_number(valuto_private.json_size((data -> 'title'))) <= valuto_private.json_number('40'::jsonb)
    and jsonb_typeof((data -> 'budget')) = 'number'
    and valuto_private.json_number((data -> 'budget')) > valuto_private.json_number('0'::jsonb)
    and valuto_private.json_number((data -> 'budget')) <= valuto_private.json_number('10000000'::jsonb)
    and jsonb_typeof((data -> 'startDate')) = 'string'
    and valuto_private.json_number(valuto_private.json_size((data -> 'startDate'))) <= valuto_private.json_number('10'::jsonb)
    and ((data -> 'startDate') #>> '{}') ~ ('(?p)\A(?:' || ('"^([0-9]{4}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01]))?$"'::jsonb #>> '{}') || ')\Z')
    and jsonb_typeof((data -> 'endDate')) = 'string'
    and valuto_private.json_number(valuto_private.json_size((data -> 'endDate'))) <= valuto_private.json_number('10'::jsonb)
    and ((data -> 'endDate') #>> '{}') ~ ('(?p)\A(?:' || ('"^([0-9]{4}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01]))?$"'::jsonb #>> '{}') || ')\Z')
    and jsonb_typeof((data -> 'emoji')) = 'string'
    and valuto_private.json_number(valuto_private.json_size((data -> 'emoji'))) >= valuto_private.json_number('1'::jsonb)
    and valuto_private.json_number(valuto_private.json_size((data -> 'emoji'))) <= valuto_private.json_number('16'::jsonb)
    and jsonb_typeof((data -> 'accentColor')) = 'string'
    and valuto_private.json_size((data -> 'accentColor')) = '7'::jsonb
    and ((data -> 'accentColor') #>> '{}') ~ ('(?p)\A(?:' || ('"^#[0-9A-Fa-f]{6}$"'::jsonb #>> '{}') || ')\Z')
    and jsonb_typeof((data -> 'note')) = 'string'
    and valuto_private.json_number(valuto_private.json_size((data -> 'note'))) <= valuto_private.json_number('100'::jsonb)
    and jsonb_typeof((data -> 'items')) = 'array'
    and valuto_private.json_number(valuto_private.json_size((data -> 'items'))) <= valuto_private.json_number('50'::jsonb)
    and (valuto_private.json_size((data -> 'items')) = '0'::jsonb
      or (valuto_private.is_valid_trip_item(((data -> 'items') -> 0)) = 'true'::jsonb))
    and (valuto_private.is_timestamp((data -> 'createdAt')) = 'true'::jsonb)));
$$;

create function valuto_private.is_valid_warranty_item(data jsonb) returns jsonb
language sql stable set search_path = ''
as $$
  select to_jsonb(((valuto_private.json_keys(data)) @> (jsonb_build_array('"id"'::jsonb, '"title"'::jsonb, '"merchant"'::jsonb, '"amount"'::jsonb, '"purchaseDate"'::jsonb, '"warrantyMonths"'::jsonb, '"categoryName"'::jsonb, '"note"'::jsonb, '"hasLocalPhoto"'::jsonb, '"createdAt"'::jsonb))
    and (valuto_private.json_keys(data)) <@ (jsonb_build_array('"id"'::jsonb, '"title"'::jsonb, '"merchant"'::jsonb, '"amount"'::jsonb, '"purchaseDate"'::jsonb, '"warrantyMonths"'::jsonb, '"categoryName"'::jsonb, '"note"'::jsonb, '"hasLocalPhoto"'::jsonb, '"createdAt"'::jsonb))
    and (valuto_private.is_valid_id((data -> 'id')) = 'true'::jsonb)
    and jsonb_typeof((data -> 'title')) = 'string'
    and valuto_private.json_number(valuto_private.json_size((data -> 'title'))) >= valuto_private.json_number('1'::jsonb)
    and valuto_private.json_number(valuto_private.json_size((data -> 'title'))) <= valuto_private.json_number('40'::jsonb)
    and jsonb_typeof((data -> 'merchant')) = 'string'
    and valuto_private.json_number(valuto_private.json_size((data -> 'merchant'))) <= valuto_private.json_number('40'::jsonb)
    and jsonb_typeof((data -> 'amount')) = 'number'
    and valuto_private.json_number((data -> 'amount')) > valuto_private.json_number('0'::jsonb)
    and valuto_private.json_number((data -> 'amount')) <= valuto_private.json_number('100000000'::jsonb)
    and jsonb_typeof((data -> 'purchaseDate')) = 'string'
    and valuto_private.json_size((data -> 'purchaseDate')) = '10'::jsonb
    and ((data -> 'purchaseDate') #>> '{}') ~ ('(?p)\A(?:' || ('"^[0-9]{4}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$"'::jsonb #>> '{}') || ')\Z')
    and jsonb_typeof((data -> 'warrantyMonths')) = 'number' and ((data -> 'warrantyMonths') #>> '{}') ~ '^-?[0-9]+$'
    and valuto_private.json_number((data -> 'warrantyMonths')) >= valuto_private.json_number('0'::jsonb)
    and valuto_private.json_number((data -> 'warrantyMonths')) <= valuto_private.json_number('120'::jsonb)
    and jsonb_typeof((data -> 'categoryName')) = 'string'
    and valuto_private.json_number(valuto_private.json_size((data -> 'categoryName'))) >= valuto_private.json_number('1'::jsonb)
    and valuto_private.json_number(valuto_private.json_size((data -> 'categoryName'))) <= valuto_private.json_number('30'::jsonb)
    and jsonb_typeof((data -> 'note')) = 'string'
    and valuto_private.json_number(valuto_private.json_size((data -> 'note'))) <= valuto_private.json_number('100'::jsonb)
    and jsonb_typeof((data -> 'hasLocalPhoto')) = 'boolean'
    and (valuto_private.is_timestamp((data -> 'createdAt')) = 'true'::jsonb)));
$$;

create function valuto_private.rules_public_profiles(operation text, parent_id text, document_id text, old_data jsonb, new_data jsonb, after_data jsonb) returns boolean
language plpgsql stable set search_path = ''
as $$
declare
  user_id jsonb := to_jsonb(document_id);
begin
  return coalesce(case operation
    when 'get' then ((valuto_private.is_valid_id(user_id) = 'true'::jsonb)
      and valuto_private.actor() is not null)
    when 'list' then ('false'::jsonb = 'true'::jsonb)
    when 'create' then ((valuto_private.verified() = 'true'::jsonb)
      and (valuto_private.is_valid_id(user_id) = 'true'::jsonb)
      and valuto_private.actor() = user_id
      and (valuto_private.is_valid_public_profile(new_data) = 'true'::jsonb)
      and (new_data -> 'updatedAt') = valuto_private.request_time())
    when 'update' then ((valuto_private.verified() = 'true'::jsonb)
      and (valuto_private.is_valid_id(user_id) = 'true'::jsonb)
      and valuto_private.actor() = user_id
      and (valuto_private.is_valid_public_profile(new_data) = 'true'::jsonb)
      and (new_data -> 'uid') = (old_data -> 'uid')
      and (new_data -> 'updatedAt') = valuto_private.request_time()
      and ((valuto_private.json_diff(new_data, old_data) -> 'affectedKeys')) <@ (jsonb_build_array('"name"'::jsonb, '"username"'::jsonb, '"emoji"'::jsonb, '"photoUrl"'::jsonb, '"updatedAt"'::jsonb)))
    when 'delete' then ('false'::jsonb = 'true'::jsonb)
    else false end, false);
end;
$$;

create function valuto_private.rules_usernames(operation text, parent_id text, document_id text, old_data jsonb, new_data jsonb, after_data jsonb) returns boolean
language plpgsql stable set search_path = ''
as $$
declare
  username_id jsonb := to_jsonb(document_id);
begin
  return coalesce(case operation
    when 'get' then ((valuto_private.is_valid_username(username_id) = 'true'::jsonb)
      and valuto_private.actor() is not null)
    when 'list' then ('false'::jsonb = 'true'::jsonb)
    when 'create' then ((valuto_private.verified() = 'true'::jsonb)
      and (valuto_private.is_valid_username(username_id) = 'true'::jsonb)
      and (valuto_private.is_valid_username_claim(new_data, username_id) = 'true'::jsonb)
      and (new_data -> 'createdAt') = valuto_private.request_time())
    when 'update' then ('false'::jsonb = 'true'::jsonb)
    when 'delete' then ((valuto_private.verified() = 'true'::jsonb)
      and (valuto_private.is_valid_username(username_id) = 'true'::jsonb)
      and (old_data -> 'uid') = valuto_private.actor())
    else false end, false);
end;
$$;

create function valuto_private.rules_users(operation text, parent_id text, document_id text, old_data jsonb, new_data jsonb, after_data jsonb) returns boolean
language plpgsql stable set search_path = ''
as $$
declare
  user_id jsonb := to_jsonb(document_id);
begin
  return coalesce(case operation
    when 'get' then ((valuto_private.is_valid_id(user_id) = 'true'::jsonb)
      and valuto_private.actor() = user_id)
    when 'list' then ('false'::jsonb = 'true'::jsonb)
    when 'create' then ((valuto_private.verified() = 'true'::jsonb)
      and (valuto_private.is_valid_id(user_id) = 'true'::jsonb)
      and valuto_private.actor() = user_id
      and (valuto_private.is_valid_user_profile(new_data) = 'true'::jsonb)
      and (new_data -> 'familyId') = '""'::jsonb
      and (not (valuto_private.json_contains(new_data, '"pendingFamilyId"'::jsonb) = 'true'::jsonb)
        or (new_data -> 'pendingFamilyId') = '""'::jsonb)
      and (new_data -> 'createdAt') = valuto_private.request_time())
    when 'update' then ((valuto_private.verified() = 'true'::jsonb)
      and (valuto_private.is_valid_id(user_id) = 'true'::jsonb)
      and valuto_private.actor() = user_id
      and (valuto_private.is_valid_user_profile(new_data) = 'true'::jsonb)
      and (new_data -> 'uid') = (old_data -> 'uid')
      and (new_data -> 'createdAt') = (old_data -> 'createdAt')
      and (((valuto_private.json_diff(new_data, old_data) -> 'affectedKeys')) <@ (jsonb_build_array('"name"'::jsonb, '"username"'::jsonb, '"email"'::jsonb, '"photoUrl"'::jsonb, '"emoji"'::jsonb, '"profileCompleted"'::jsonb))
        or ((valuto_private.json_diff(new_data, old_data) -> 'affectedKeys')) <@ (jsonb_build_array('"pendingFamilyId"'::jsonb))
        or (((valuto_private.json_diff(new_data, old_data) -> 'affectedKeys')) <@ (jsonb_build_array('"familyId"'::jsonb, '"pendingFamilyId"'::jsonb))
          and ((new_data -> 'familyId') = '""'::jsonb
            or ((valuto_private.is_valid_id((new_data -> 'familyId')) = 'true'::jsonb)
              and ((valuto_private.get_data(('"families"'::jsonb #>> '{}'), ((new_data -> 'familyId') #>> '{}')) is not null
                  and (valuto_private.json_contains((valuto_private.get_data(('"families"'::jsonb #>> '{}'), ((new_data -> 'familyId') #>> '{}')) -> 'members'), valuto_private.actor()) = 'true'::jsonb))
                or (valuto_private.json_contains((valuto_private.get_after(('"families"'::jsonb #>> '{}'), ((new_data -> 'familyId') #>> '{}'), after_data) -> 'members'), valuto_private.actor()) = 'true'::jsonb)))))))
    when 'delete' then ('false'::jsonb = 'true'::jsonb)
    else false end, false);
end;
$$;

create function valuto_private.rules_categories(operation text, parent_id text, document_id text, old_data jsonb, new_data jsonb, after_data jsonb) returns boolean
language plpgsql stable set search_path = ''
as $$
declare
  user_id jsonb := to_jsonb(parent_id);
  cat_id jsonb := to_jsonb(document_id);
begin
  return coalesce(case operation
    when 'get' then ((valuto_private.is_valid_id(user_id) = 'true'::jsonb)
      and (valuto_private.is_valid_id(cat_id) = 'true'::jsonb)
      and valuto_private.actor() = user_id)
    when 'list' then valuto_private.actor() = user_id
    when 'create' then ((valuto_private.verified() = 'true'::jsonb)
      and (valuto_private.is_valid_id(user_id) = 'true'::jsonb)
      and (valuto_private.is_valid_id(cat_id) = 'true'::jsonb)
      and valuto_private.actor() = user_id
      and (valuto_private.is_valid_category(new_data) = 'true'::jsonb)
      and (new_data -> 'id') = cat_id)
    when 'update' then ('false'::jsonb = 'true'::jsonb)
    when 'delete' then ((valuto_private.verified() = 'true'::jsonb)
      and (valuto_private.is_valid_id(user_id) = 'true'::jsonb)
      and (valuto_private.is_valid_id(cat_id) = 'true'::jsonb)
      and valuto_private.actor() = user_id)
    else false end, false);
end;
$$;

create function valuto_private.rules_reminders(operation text, parent_id text, document_id text, old_data jsonb, new_data jsonb, after_data jsonb) returns boolean
language plpgsql stable set search_path = ''
as $$
declare
  user_id jsonb := to_jsonb(parent_id);
  reminder_id jsonb := to_jsonb(document_id);
begin
  return coalesce(case operation
    when 'get' then ((valuto_private.is_valid_id(user_id) = 'true'::jsonb)
      and (valuto_private.is_valid_id(reminder_id) = 'true'::jsonb)
      and valuto_private.actor() = user_id)
    when 'list' then valuto_private.actor() = user_id
    when 'create' then ((valuto_private.verified() = 'true'::jsonb)
      and (valuto_private.is_valid_id(user_id) = 'true'::jsonb)
      and (valuto_private.is_valid_id(reminder_id) = 'true'::jsonb)
      and valuto_private.actor() = user_id
      and (valuto_private.is_valid_reminder(new_data) = 'true'::jsonb)
      and (new_data -> 'id') = reminder_id
      and (new_data -> 'createdAt') = valuto_private.request_time())
    when 'update' then ((valuto_private.verified() = 'true'::jsonb)
      and (valuto_private.is_valid_id(user_id) = 'true'::jsonb)
      and (valuto_private.is_valid_id(reminder_id) = 'true'::jsonb)
      and valuto_private.actor() = user_id
      and (valuto_private.is_valid_reminder(new_data) = 'true'::jsonb)
      and (new_data -> 'id') = (old_data -> 'id')
      and (new_data -> 'createdAt') = (old_data -> 'createdAt')
      and ((valuto_private.json_diff(new_data, old_data) -> 'affectedKeys')) <@ (jsonb_build_array('"title"'::jsonb, '"amount"'::jsonb, '"dueDay"'::jsonb, '"frequency"'::jsonb, '"categoryName"'::jsonb, '"categoryEmoji"'::jsonb, '"note"'::jsonb, '"lastPaidMonth"'::jsonb, '"dueDate"'::jsonb, '"paidOccurrenceKeys"'::jsonb, '"skippedOccurrenceKeys"'::jsonb, '"completed"'::jsonb)))
    when 'delete' then ((valuto_private.verified() = 'true'::jsonb)
      and (valuto_private.is_valid_id(user_id) = 'true'::jsonb)
      and (valuto_private.is_valid_id(reminder_id) = 'true'::jsonb)
      and valuto_private.actor() = user_id)
    else false end, false);
end;
$$;

create function valuto_private.rules_plans(operation text, parent_id text, document_id text, old_data jsonb, new_data jsonb, after_data jsonb) returns boolean
language plpgsql stable set search_path = ''
as $$
declare
  user_id jsonb := to_jsonb(parent_id);
  plan_id jsonb := to_jsonb(document_id);
begin
  return coalesce(case operation
    when 'get' then ((valuto_private.is_valid_id(user_id) = 'true'::jsonb)
      and (valuto_private.is_valid_id(plan_id) = 'true'::jsonb)
      and valuto_private.actor() = user_id)
    when 'list' then valuto_private.actor() = user_id
    when 'create' then ((valuto_private.verified() = 'true'::jsonb)
      and (valuto_private.is_valid_id(user_id) = 'true'::jsonb)
      and (valuto_private.is_valid_id(plan_id) = 'true'::jsonb)
      and valuto_private.actor() = user_id
      and (valuto_private.is_valid_plan(new_data) = 'true'::jsonb)
      and (new_data -> 'id') = plan_id
      and (new_data -> 'createdAt') = valuto_private.request_time())
    when 'update' then ((valuto_private.verified() = 'true'::jsonb)
      and (valuto_private.is_valid_id(user_id) = 'true'::jsonb)
      and (valuto_private.is_valid_id(plan_id) = 'true'::jsonb)
      and valuto_private.actor() = user_id
      and (valuto_private.is_valid_plan(new_data) = 'true'::jsonb)
      and (new_data -> 'id') = (old_data -> 'id')
      and (new_data -> 'createdAt') = (old_data -> 'createdAt')
      and ((valuto_private.json_diff(new_data, old_data) -> 'affectedKeys')) <@ (jsonb_build_array('"title"'::jsonb, '"targetAmount"'::jsonb, '"savedAmount"'::jsonb, '"monthlySave"'::jsonb, '"priority"'::jsonb, '"targetDate"'::jsonb, '"categoryName"'::jsonb, '"categoryEmoji"'::jsonb, '"note"'::jsonb, '"purchased"'::jsonb)))
    when 'delete' then ((valuto_private.verified() = 'true'::jsonb)
      and (valuto_private.is_valid_id(user_id) = 'true'::jsonb)
      and (valuto_private.is_valid_id(plan_id) = 'true'::jsonb)
      and valuto_private.actor() = user_id)
    else false end, false);
end;
$$;

create function valuto_private.rules_incomes(operation text, parent_id text, document_id text, old_data jsonb, new_data jsonb, after_data jsonb) returns boolean
language plpgsql stable set search_path = ''
as $$
declare
  user_id jsonb := to_jsonb(parent_id);
  income_id jsonb := to_jsonb(document_id);
begin
  return coalesce(case operation
    when 'get' then ((valuto_private.is_valid_id(user_id) = 'true'::jsonb)
      and (valuto_private.is_valid_id(income_id) = 'true'::jsonb)
      and valuto_private.actor() = user_id)
    when 'list' then valuto_private.actor() = user_id
    when 'create' then ((valuto_private.verified() = 'true'::jsonb)
      and (valuto_private.is_valid_id(user_id) = 'true'::jsonb)
      and (valuto_private.is_valid_id(income_id) = 'true'::jsonb)
      and valuto_private.actor() = user_id
      and (valuto_private.is_valid_income(new_data) = 'true'::jsonb)
      and (new_data -> 'id') = income_id
      and (new_data -> 'createdAt') = valuto_private.request_time())
    when 'update' then ((valuto_private.verified() = 'true'::jsonb)
      and (valuto_private.is_valid_id(user_id) = 'true'::jsonb)
      and (valuto_private.is_valid_id(income_id) = 'true'::jsonb)
      and valuto_private.actor() = user_id
      and (valuto_private.is_valid_income(new_data) = 'true'::jsonb)
      and (new_data -> 'id') = (old_data -> 'id')
      and (new_data -> 'createdAt') = (old_data -> 'createdAt')
      and ((valuto_private.json_diff(new_data, old_data) -> 'affectedKeys')) <@ (jsonb_build_array('"title"'::jsonb, '"amount"'::jsonb, '"source"'::jsonb, '"month"'::jsonb, '"year"'::jsonb, '"receivedAt"'::jsonb, '"note"'::jsonb)))
    when 'delete' then ((valuto_private.verified() = 'true'::jsonb)
      and (valuto_private.is_valid_id(user_id) = 'true'::jsonb)
      and (valuto_private.is_valid_id(income_id) = 'true'::jsonb)
      and valuto_private.actor() = user_id)
    else false end, false);
end;
$$;

create function valuto_private.rules_category_budgets(operation text, parent_id text, document_id text, old_data jsonb, new_data jsonb, after_data jsonb) returns boolean
language plpgsql stable set search_path = ''
as $$
declare
  user_id jsonb := to_jsonb(parent_id);
  cat_budget_id jsonb := to_jsonb(document_id);
begin
  return coalesce(case operation
    when 'get' then ((valuto_private.is_valid_id(user_id) = 'true'::jsonb)
      and (valuto_private.is_valid_id(cat_budget_id) = 'true'::jsonb)
      and valuto_private.actor() = user_id)
    when 'list' then valuto_private.actor() = user_id
    when 'create' then ((valuto_private.verified() = 'true'::jsonb)
      and (valuto_private.is_valid_id(user_id) = 'true'::jsonb)
      and (valuto_private.is_valid_id(cat_budget_id) = 'true'::jsonb)
      and valuto_private.actor() = user_id
      and (valuto_private.is_valid_category_budget(new_data) = 'true'::jsonb)
      and (new_data -> 'id') = cat_budget_id)
    when 'update' then ((valuto_private.verified() = 'true'::jsonb)
      and (valuto_private.is_valid_id(user_id) = 'true'::jsonb)
      and (valuto_private.is_valid_id(cat_budget_id) = 'true'::jsonb)
      and valuto_private.actor() = user_id
      and (valuto_private.is_valid_category_budget(new_data) = 'true'::jsonb)
      and (new_data -> 'id') = (old_data -> 'id')
      and ((valuto_private.json_diff(new_data, old_data) -> 'affectedKeys')) <@ (jsonb_build_array('"categoryName"'::jsonb, '"limit"'::jsonb)))
    when 'delete' then ((valuto_private.verified() = 'true'::jsonb)
      and (valuto_private.is_valid_id(user_id) = 'true'::jsonb)
      and (valuto_private.is_valid_id(cat_budget_id) = 'true'::jsonb)
      and valuto_private.actor() = user_id)
    else false end, false);
end;
$$;

create function valuto_private.rules_splits(operation text, parent_id text, document_id text, old_data jsonb, new_data jsonb, after_data jsonb) returns boolean
language plpgsql stable set search_path = ''
as $$
declare
  user_id jsonb := to_jsonb(parent_id);
  split_id jsonb := to_jsonb(document_id);
begin
  return coalesce(case operation
    when 'get' then ((valuto_private.is_valid_id(user_id) = 'true'::jsonb)
      and (valuto_private.is_valid_id(split_id) = 'true'::jsonb)
      and valuto_private.actor() = user_id)
    when 'list' then valuto_private.actor() = user_id
    when 'create' then ((valuto_private.verified() = 'true'::jsonb)
      and (valuto_private.is_valid_id(user_id) = 'true'::jsonb)
      and (valuto_private.is_valid_id(split_id) = 'true'::jsonb)
      and valuto_private.actor() = user_id
      and (valuto_private.is_valid_split(new_data) = 'true'::jsonb)
      and (new_data -> 'id') = split_id
      and (new_data -> 'createdAt') = valuto_private.request_time())
    when 'update' then ((valuto_private.verified() = 'true'::jsonb)
      and (valuto_private.is_valid_id(user_id) = 'true'::jsonb)
      and (valuto_private.is_valid_id(split_id) = 'true'::jsonb)
      and valuto_private.actor() = user_id
      and (valuto_private.is_valid_split(new_data) = 'true'::jsonb)
      and (new_data -> 'id') = (old_data -> 'id')
      and (new_data -> 'createdAt') = (old_data -> 'createdAt')
      and ((valuto_private.json_diff(new_data, old_data) -> 'affectedKeys')) <@ (jsonb_build_array('"title"'::jsonb, '"totalAmount"'::jsonb, '"paidBy"'::jsonb, '"participants"'::jsonb)))
    when 'delete' then ((valuto_private.verified() = 'true'::jsonb)
      and (valuto_private.is_valid_id(user_id) = 'true'::jsonb)
      and (valuto_private.is_valid_id(split_id) = 'true'::jsonb)
      and valuto_private.actor() = user_id)
    else false end, false);
end;
$$;

create function valuto_private.rules_vaults(operation text, parent_id text, document_id text, old_data jsonb, new_data jsonb, after_data jsonb) returns boolean
language plpgsql stable set search_path = ''
as $$
declare
  user_id jsonb := to_jsonb(parent_id);
  vault_id jsonb := to_jsonb(document_id);
begin
  return coalesce(case operation
    when 'get' then ((valuto_private.is_valid_id(user_id) = 'true'::jsonb)
      and (valuto_private.is_valid_id(vault_id) = 'true'::jsonb)
      and valuto_private.actor() = user_id)
    when 'list' then valuto_private.actor() = user_id
    when 'create' then ((valuto_private.verified() = 'true'::jsonb)
      and (valuto_private.is_valid_id(user_id) = 'true'::jsonb)
      and (valuto_private.is_valid_id(vault_id) = 'true'::jsonb)
      and valuto_private.actor() = user_id
      and (valuto_private.is_valid_vault(new_data) = 'true'::jsonb)
      and (new_data -> 'id') = vault_id
      and (new_data -> 'createdAt') = valuto_private.request_time())
    when 'update' then ((valuto_private.verified() = 'true'::jsonb)
      and (valuto_private.is_valid_id(user_id) = 'true'::jsonb)
      and (valuto_private.is_valid_id(vault_id) = 'true'::jsonb)
      and valuto_private.actor() = user_id
      and (valuto_private.is_valid_vault(new_data) = 'true'::jsonb)
      and (new_data -> 'id') = (old_data -> 'id')
      and (new_data -> 'createdAt') = (old_data -> 'createdAt')
      and ((valuto_private.json_diff(new_data, old_data) -> 'affectedKeys')) <@ (jsonb_build_array('"title"'::jsonb, '"targetAmount"'::jsonb, '"currentAmount"'::jsonb, '"monthlyTarget"'::jsonb, '"categoryEmoji"'::jsonb, '"accentColor"'::jsonb, '"spaceType"'::jsonb, '"targetDate"'::jsonb, '"locked"'::jsonb, '"note"'::jsonb, '"recentActivity"'::jsonb)))
    when 'delete' then ((valuto_private.verified() = 'true'::jsonb)
      and (valuto_private.is_valid_id(user_id) = 'true'::jsonb)
      and (valuto_private.is_valid_id(vault_id) = 'true'::jsonb)
      and valuto_private.actor() = user_id)
    else false end, false);
end;
$$;

create function valuto_private.rules_net_worth_items(operation text, parent_id text, document_id text, old_data jsonb, new_data jsonb, after_data jsonb) returns boolean
language plpgsql stable set search_path = ''
as $$
declare
  user_id jsonb := to_jsonb(parent_id);
  item_id jsonb := to_jsonb(document_id);
begin
  return coalesce(case operation
    when 'get' then ((valuto_private.is_valid_id(user_id) = 'true'::jsonb)
      and (valuto_private.is_valid_id(item_id) = 'true'::jsonb)
      and valuto_private.actor() = user_id)
    when 'list' then valuto_private.actor() = user_id
    when 'create' then ((valuto_private.verified() = 'true'::jsonb)
      and (valuto_private.is_valid_id(user_id) = 'true'::jsonb)
      and (valuto_private.is_valid_id(item_id) = 'true'::jsonb)
      and valuto_private.actor() = user_id
      and (valuto_private.is_valid_net_worth_item(new_data) = 'true'::jsonb)
      and (new_data -> 'id') = item_id
      and (new_data -> 'createdAt') = valuto_private.request_time()
      and (new_data -> 'updatedAt') = valuto_private.request_time())
    when 'update' then ((valuto_private.verified() = 'true'::jsonb)
      and (valuto_private.is_valid_id(user_id) = 'true'::jsonb)
      and (valuto_private.is_valid_id(item_id) = 'true'::jsonb)
      and valuto_private.actor() = user_id
      and (valuto_private.is_valid_net_worth_item(new_data) = 'true'::jsonb)
      and (new_data -> 'id') = (old_data -> 'id')
      and (new_data -> 'createdAt') = (old_data -> 'createdAt')
      and (new_data -> 'updatedAt') = valuto_private.request_time()
      and ((valuto_private.json_diff(new_data, old_data) -> 'affectedKeys')) <@ (jsonb_build_array('"kind"'::jsonb, '"category"'::jsonb, '"title"'::jsonb, '"amount"'::jsonb, '"institution"'::jsonb, '"note"'::jsonb, '"updatedAt"'::jsonb)))
    when 'delete' then ((valuto_private.verified() = 'true'::jsonb)
      and (valuto_private.is_valid_id(user_id) = 'true'::jsonb)
      and (valuto_private.is_valid_id(item_id) = 'true'::jsonb)
      and valuto_private.actor() = user_id)
    else false end, false);
end;
$$;

create function valuto_private.rules_templates(operation text, parent_id text, document_id text, old_data jsonb, new_data jsonb, after_data jsonb) returns boolean
language plpgsql stable set search_path = ''
as $$
declare
  user_id jsonb := to_jsonb(parent_id);
  template_id jsonb := to_jsonb(document_id);
begin
  return coalesce(case operation
    when 'get' then ((valuto_private.is_valid_id(user_id) = 'true'::jsonb)
      and (valuto_private.is_valid_id(template_id) = 'true'::jsonb)
      and valuto_private.actor() = user_id)
    when 'list' then valuto_private.actor() = user_id
    when 'create' then ((valuto_private.verified() = 'true'::jsonb)
      and (valuto_private.is_valid_id(user_id) = 'true'::jsonb)
      and (valuto_private.is_valid_id(template_id) = 'true'::jsonb)
      and valuto_private.actor() = user_id
      and (valuto_private.is_valid_expense_template(new_data) = 'true'::jsonb)
      and (new_data -> 'id') = template_id
      and (new_data -> 'createdAt') = valuto_private.request_time())
    when 'update' then ((valuto_private.verified() = 'true'::jsonb)
      and (valuto_private.is_valid_id(user_id) = 'true'::jsonb)
      and (valuto_private.is_valid_id(template_id) = 'true'::jsonb)
      and valuto_private.actor() = user_id
      and (valuto_private.is_valid_expense_template(new_data) = 'true'::jsonb)
      and (new_data -> 'id') = (old_data -> 'id')
      and (new_data -> 'createdAt') = (old_data -> 'createdAt')
      and ((valuto_private.json_diff(new_data, old_data) -> 'affectedKeys')) <@ (jsonb_build_array('"label"'::jsonb, '"categoryId"'::jsonb, '"categoryName"'::jsonb, '"categoryEmoji"'::jsonb, '"amount"'::jsonb, '"note"'::jsonb, '"paymentMethod"'::jsonb)))
    when 'delete' then ((valuto_private.verified() = 'true'::jsonb)
      and (valuto_private.is_valid_id(user_id) = 'true'::jsonb)
      and (valuto_private.is_valid_id(template_id) = 'true'::jsonb)
      and valuto_private.actor() = user_id)
    else false end, false);
end;
$$;

create function valuto_private.rules_trips(operation text, parent_id text, document_id text, old_data jsonb, new_data jsonb, after_data jsonb) returns boolean
language plpgsql stable set search_path = ''
as $$
declare
  user_id jsonb := to_jsonb(parent_id);
  trip_id jsonb := to_jsonb(document_id);
begin
  return coalesce(case operation
    when 'get' then ((valuto_private.is_valid_id(user_id) = 'true'::jsonb)
      and (valuto_private.is_valid_id(trip_id) = 'true'::jsonb)
      and valuto_private.actor() = user_id)
    when 'list' then valuto_private.actor() = user_id
    when 'create' then ((valuto_private.verified() = 'true'::jsonb)
      and (valuto_private.is_valid_id(user_id) = 'true'::jsonb)
      and (valuto_private.is_valid_id(trip_id) = 'true'::jsonb)
      and valuto_private.actor() = user_id
      and (valuto_private.is_valid_trip_budget(new_data) = 'true'::jsonb)
      and (new_data -> 'id') = trip_id
      and (new_data -> 'createdAt') = valuto_private.request_time())
    when 'update' then ((valuto_private.verified() = 'true'::jsonb)
      and (valuto_private.is_valid_id(user_id) = 'true'::jsonb)
      and (valuto_private.is_valid_id(trip_id) = 'true'::jsonb)
      and valuto_private.actor() = user_id
      and (valuto_private.is_valid_trip_budget(new_data) = 'true'::jsonb)
      and (new_data -> 'id') = (old_data -> 'id')
      and (new_data -> 'createdAt') = (old_data -> 'createdAt')
      and ((valuto_private.json_diff(new_data, old_data) -> 'affectedKeys')) <@ (jsonb_build_array('"title"'::jsonb, '"budget"'::jsonb, '"startDate"'::jsonb, '"endDate"'::jsonb, '"emoji"'::jsonb, '"accentColor"'::jsonb, '"note"'::jsonb, '"items"'::jsonb)))
    when 'delete' then ((valuto_private.verified() = 'true'::jsonb)
      and (valuto_private.is_valid_id(user_id) = 'true'::jsonb)
      and (valuto_private.is_valid_id(trip_id) = 'true'::jsonb)
      and valuto_private.actor() = user_id)
    else false end, false);
end;
$$;

create function valuto_private.rules_receipts(operation text, parent_id text, document_id text, old_data jsonb, new_data jsonb, after_data jsonb) returns boolean
language plpgsql stable set search_path = ''
as $$
declare
  user_id jsonb := to_jsonb(parent_id);
  receipt_id jsonb := to_jsonb(document_id);
begin
  return coalesce(case operation
    when 'get' then ((valuto_private.is_valid_id(user_id) = 'true'::jsonb)
      and (valuto_private.is_valid_id(receipt_id) = 'true'::jsonb)
      and valuto_private.actor() = user_id)
    when 'list' then valuto_private.actor() = user_id
    when 'create' then ((valuto_private.verified() = 'true'::jsonb)
      and (valuto_private.is_valid_id(user_id) = 'true'::jsonb)
      and (valuto_private.is_valid_id(receipt_id) = 'true'::jsonb)
      and valuto_private.actor() = user_id
      and (valuto_private.is_valid_warranty_item(new_data) = 'true'::jsonb)
      and (new_data -> 'id') = receipt_id
      and (new_data -> 'createdAt') = valuto_private.request_time())
    when 'update' then ((valuto_private.verified() = 'true'::jsonb)
      and (valuto_private.is_valid_id(user_id) = 'true'::jsonb)
      and (valuto_private.is_valid_id(receipt_id) = 'true'::jsonb)
      and valuto_private.actor() = user_id
      and (valuto_private.is_valid_warranty_item(new_data) = 'true'::jsonb)
      and (new_data -> 'id') = (old_data -> 'id')
      and (new_data -> 'createdAt') = (old_data -> 'createdAt')
      and ((valuto_private.json_diff(new_data, old_data) -> 'affectedKeys')) <@ (jsonb_build_array('"title"'::jsonb, '"merchant"'::jsonb, '"amount"'::jsonb, '"purchaseDate"'::jsonb, '"warrantyMonths"'::jsonb, '"categoryName"'::jsonb, '"note"'::jsonb, '"hasLocalPhoto"'::jsonb)))
    when 'delete' then ((valuto_private.verified() = 'true'::jsonb)
      and (valuto_private.is_valid_id(user_id) = 'true'::jsonb)
      and (valuto_private.is_valid_id(receipt_id) = 'true'::jsonb)
      and valuto_private.actor() = user_id)
    else false end, false);
end;
$$;

create function valuto_private.rules_families(operation text, parent_id text, document_id text, old_data jsonb, new_data jsonb, after_data jsonb) returns boolean
language plpgsql stable set search_path = ''
as $$
declare
  family_id jsonb := to_jsonb(document_id);
begin
  return coalesce(case operation
    when 'get' then ((valuto_private.is_valid_id(family_id) = 'true'::jsonb)
      and valuto_private.actor() is not null)
    when 'list' then (valuto_private.actor() is not null
      and (valuto_private.json_contains((old_data -> 'members'), valuto_private.actor()) = 'true'::jsonb))
    when 'create' then ((valuto_private.verified() = 'true'::jsonb)
      and (valuto_private.is_valid_id(family_id) = 'true'::jsonb)
      and (valuto_private.is_valid_family_group(new_data) = 'true'::jsonb)
      and (new_data -> 'id') = family_id
      and (new_data -> 'createdBy') = valuto_private.actor()
      and (new_data -> 'admins') = jsonb_build_array(valuto_private.actor())
      and (new_data -> 'members') = jsonb_build_array(valuto_private.actor())
      and (new_data -> 'createdAt') = valuto_private.request_time()
      and (valuto_private.get_after(('"users"'::jsonb #>> '{}'), (valuto_private.actor() #>> '{}'), after_data) -> 'familyId') = family_id)
    when 'update' then ((valuto_private.verified() = 'true'::jsonb)
      and (valuto_private.is_valid_id(family_id) = 'true'::jsonb)
      and (valuto_private.is_valid_family_group(new_data) = 'true'::jsonb)
      and (new_data -> 'id') = (old_data -> 'id')
      and (new_data -> 'createdBy') = (old_data -> 'createdBy')
      and (new_data -> 'createdAt') = (old_data -> 'createdAt')
      and (((valuto_private.is_family_admin_data(old_data) = 'true'::jsonb)
          and ((valuto_private.json_diff(new_data, old_data) -> 'affectedKeys')) <@ (jsonb_build_array('"monthlyBudget"'::jsonb)))
        or ((valuto_private.is_family_admin_data(old_data) = 'true'::jsonb)
          and ((valuto_private.json_diff(new_data, old_data) -> 'affectedKeys')) <@ (jsonb_build_array('"name"'::jsonb)))
        or ((valuto_private.json_contains((old_data -> 'members'), valuto_private.actor()) = 'true'::jsonb)
          and ((valuto_private.json_diff(new_data, old_data) -> 'affectedKeys')) <@ (jsonb_build_array('"memberProfiles"'::jsonb))
          and ((not (valuto_private.json_contains(old_data, '"memberProfiles"'::jsonb) = 'true'::jsonb)
              and (valuto_private.json_keys((new_data -> 'memberProfiles'))) <@ (jsonb_build_array(valuto_private.actor())))
            or ((valuto_private.json_contains(old_data, '"memberProfiles"'::jsonb) = 'true'::jsonb)
              and ((valuto_private.json_diff((new_data -> 'memberProfiles'), (old_data -> 'memberProfiles')) -> 'affectedKeys')) <@ (jsonb_build_array(valuto_private.actor())))))
        or ((valuto_private.is_family_admin_data(old_data) = 'true'::jsonb)
          and ((valuto_private.json_diff(new_data, old_data) -> 'affectedKeys')) <@ (jsonb_build_array('"admins"'::jsonb))
          and jsonb_typeof((new_data -> 'admins')) = 'array'
          and valuto_private.json_number(valuto_private.json_size((new_data -> 'admins'))) >= valuto_private.json_number('1'::jsonb)
          and valuto_private.json_number(valuto_private.json_size((new_data -> 'admins'))) <= valuto_private.json_number('20'::jsonb)
          and ((old_data -> 'members')) @> ((new_data -> 'admins')))
        or ((valuto_private.is_family_admin_data(old_data) = 'true'::jsonb)
          and valuto_private.json_number(valuto_private.json_size((old_data -> 'members'))) < valuto_private.json_number('20'::jsonb)
          and valuto_private.json_size((new_data -> 'members')) = to_jsonb(valuto_private.json_number(valuto_private.json_size((old_data -> 'members'))) + valuto_private.json_number('1'::jsonb))
          and ((new_data -> 'members')) @> ((old_data -> 'members'))
          and (((valuto_private.json_diff(new_data, old_data) -> 'affectedKeys')) <@ (jsonb_build_array('"members"'::jsonb))
            or (((valuto_private.json_diff(new_data, old_data) -> 'affectedKeys')) <@ (jsonb_build_array('"members"'::jsonb, '"memberProfiles"'::jsonb))
              and ((new_data -> 'members')) @> (valuto_private.json_keys((new_data -> 'memberProfiles')))
              and (not (valuto_private.json_contains(old_data, '"memberProfiles"'::jsonb) = 'true'::jsonb)
                or (valuto_private.json_size((valuto_private.json_diff((new_data -> 'memberProfiles'), (old_data -> 'memberProfiles')) -> 'removedKeys')) = '0'::jsonb
                  and valuto_private.json_size((valuto_private.json_diff((new_data -> 'memberProfiles'), (old_data -> 'memberProfiles')) -> 'changedKeys')) = '0'::jsonb)))))
        or ((valuto_private.is_family_admin_data(old_data) = 'true'::jsonb)
          and valuto_private.json_size((new_data -> 'members')) = to_jsonb(valuto_private.json_number(valuto_private.json_size((old_data -> 'members'))) - valuto_private.json_number('1'::jsonb))
          and ((old_data -> 'members')) @> ((new_data -> 'members'))
          and ((case when (to_jsonb(valuto_private.json_size((new_data -> 'members')) = '0'::jsonb) = 'true'::jsonb) then to_jsonb((not (valuto_private.json_contains(new_data, '"admins"'::jsonb) = 'true'::jsonb)
            or valuto_private.json_size((new_data -> 'admins')) = '0'::jsonb)) else to_jsonb(((valuto_private.json_contains(new_data, '"admins"'::jsonb) = 'true'::jsonb)
            and jsonb_typeof((new_data -> 'admins')) = 'array'
            and valuto_private.json_number(valuto_private.json_size((new_data -> 'admins'))) >= valuto_private.json_number('1'::jsonb)
            and ((new_data -> 'members')) @> ((new_data -> 'admins'))
            and (valuto_private.family_admins_list(old_data)) @> ((new_data -> 'admins')))) end) = 'true'::jsonb)
          and (((valuto_private.json_diff(new_data, old_data) -> 'affectedKeys')) <@ (jsonb_build_array('"members"'::jsonb))
            or ((valuto_private.json_diff(new_data, old_data) -> 'affectedKeys')) <@ (jsonb_build_array('"members"'::jsonb, '"admins"'::jsonb))
            or (((valuto_private.json_diff(new_data, old_data) -> 'affectedKeys')) <@ (jsonb_build_array('"members"'::jsonb, '"memberProfiles"'::jsonb))
              and ((new_data -> 'members')) @> (valuto_private.json_keys((new_data -> 'memberProfiles')))
              and (not (valuto_private.json_contains(old_data, '"memberProfiles"'::jsonb) = 'true'::jsonb)
                or (valuto_private.json_size((valuto_private.json_diff((new_data -> 'memberProfiles'), (old_data -> 'memberProfiles')) -> 'addedKeys')) = '0'::jsonb
                  and valuto_private.json_size((valuto_private.json_diff((new_data -> 'memberProfiles'), (old_data -> 'memberProfiles')) -> 'changedKeys')) = '0'::jsonb)))
            or (((valuto_private.json_diff(new_data, old_data) -> 'affectedKeys')) <@ (jsonb_build_array('"members"'::jsonb, '"admins"'::jsonb, '"memberProfiles"'::jsonb))
              and ((new_data -> 'members')) @> (valuto_private.json_keys((new_data -> 'memberProfiles')))
              and (not (valuto_private.json_contains(old_data, '"memberProfiles"'::jsonb) = 'true'::jsonb)
                or (valuto_private.json_size((valuto_private.json_diff((new_data -> 'memberProfiles'), (old_data -> 'memberProfiles')) -> 'addedKeys')) = '0'::jsonb
                  and valuto_private.json_size((valuto_private.json_diff((new_data -> 'memberProfiles'), (old_data -> 'memberProfiles')) -> 'changedKeys')) = '0'::jsonb)))))
        or ((valuto_private.json_contains((old_data -> 'members'), valuto_private.actor()) = 'true'::jsonb)
          and valuto_private.json_size((new_data -> 'members')) = to_jsonb(valuto_private.json_number(valuto_private.json_size((old_data -> 'members'))) - valuto_private.json_number('1'::jsonb))
          and ((old_data -> 'members')) @> ((new_data -> 'members'))
          and not (valuto_private.json_contains((new_data -> 'members'), valuto_private.actor()) = 'true'::jsonb)
          and ((case when (to_jsonb(valuto_private.json_size((new_data -> 'members')) = '0'::jsonb) = 'true'::jsonb) then to_jsonb((not (valuto_private.json_contains(new_data, '"admins"'::jsonb) = 'true'::jsonb)
            or valuto_private.json_size((new_data -> 'admins')) = '0'::jsonb)) else to_jsonb(((valuto_private.json_contains(new_data, '"admins"'::jsonb) = 'true'::jsonb)
            and jsonb_typeof((new_data -> 'admins')) = 'array'
            and valuto_private.json_number(valuto_private.json_size((new_data -> 'admins'))) >= valuto_private.json_number('1'::jsonb)
            and ((new_data -> 'members')) @> ((new_data -> 'admins'))
            and not (valuto_private.json_contains((new_data -> 'admins'), valuto_private.actor()) = 'true'::jsonb)
            and (valuto_private.family_admins_list(old_data)) @> ((new_data -> 'admins')))) end) = 'true'::jsonb)
          and (((valuto_private.json_diff(new_data, old_data) -> 'affectedKeys')) <@ (jsonb_build_array('"members"'::jsonb))
            or ((valuto_private.json_diff(new_data, old_data) -> 'affectedKeys')) <@ (jsonb_build_array('"members"'::jsonb, '"admins"'::jsonb))
            or ((valuto_private.json_contains(old_data, '"memberProfiles"'::jsonb) = 'true'::jsonb)
              and (((valuto_private.json_diff(new_data, old_data) -> 'affectedKeys')) <@ (jsonb_build_array('"members"'::jsonb, '"memberProfiles"'::jsonb))
                or ((valuto_private.json_diff(new_data, old_data) -> 'affectedKeys')) <@ (jsonb_build_array('"members"'::jsonb, '"admins"'::jsonb, '"memberProfiles"'::jsonb)))
              and not (valuto_private.json_contains((new_data -> 'memberProfiles'), valuto_private.actor()) = 'true'::jsonb)
              and ((valuto_private.json_diff((new_data -> 'memberProfiles'), (old_data -> 'memberProfiles')) -> 'removedKeys')) <@ (jsonb_build_array(valuto_private.actor()))
              and valuto_private.json_size((valuto_private.json_diff((new_data -> 'memberProfiles'), (old_data -> 'memberProfiles')) -> 'addedKeys')) = '0'::jsonb
              and valuto_private.json_size((valuto_private.json_diff((new_data -> 'memberProfiles'), (old_data -> 'memberProfiles')) -> 'changedKeys')) = '0'::jsonb))
          and (valuto_private.get_after(('"users"'::jsonb #>> '{}'), (valuto_private.actor() #>> '{}'), after_data) -> 'familyId') = '""'::jsonb)))
    when 'delete' then ('false'::jsonb = 'true'::jsonb)
    else false end, false);
end;
$$;

create function valuto_private.rules_join_requests(operation text, parent_id text, document_id text, old_data jsonb, new_data jsonb, after_data jsonb) returns boolean
language plpgsql stable set search_path = ''
as $$
declare
  family_id jsonb := to_jsonb(parent_id);
  request_id jsonb := to_jsonb(document_id);
begin
  return coalesce(case operation
    when 'get' then ((valuto_private.is_valid_id(family_id) = 'true'::jsonb)
      and (valuto_private.is_valid_id(request_id) = 'true'::jsonb)
      and valuto_private.actor() is not null
      and (valuto_private.actor() = request_id
        or (valuto_private.is_family_admin(family_id) = 'true'::jsonb)))
    when 'list' then (valuto_private.actor() is not null
      and (valuto_private.is_family_admin(family_id) = 'true'::jsonb))
    when 'create' then ((valuto_private.verified() = 'true'::jsonb)
      and (valuto_private.is_valid_id(family_id) = 'true'::jsonb)
      and (valuto_private.is_valid_id(request_id) = 'true'::jsonb)
      and valuto_private.actor() = request_id
      and (valuto_private.is_valid_join_request(new_data, family_id, request_id) = 'true'::jsonb)
      and (new_data -> 'createdAt') = valuto_private.request_time()
      and valuto_private.get_data(('"families"'::jsonb #>> '{}'), (family_id #>> '{}')) is not null
      and not (valuto_private.json_contains((valuto_private.get_data(('"families"'::jsonb #>> '{}'), (family_id #>> '{}')) -> 'members'), valuto_private.actor()) = 'true'::jsonb))
    when 'update' then ('false'::jsonb = 'true'::jsonb)
    when 'delete' then ((valuto_private.verified() = 'true'::jsonb)
      and (valuto_private.is_valid_id(family_id) = 'true'::jsonb)
      and (valuto_private.is_valid_id(request_id) = 'true'::jsonb)
      and (valuto_private.actor() = request_id
        or (valuto_private.is_family_admin(family_id) = 'true'::jsonb)))
    else false end, false);
end;
$$;

create function valuto_private.rules_budgets(operation text, parent_id text, document_id text, old_data jsonb, new_data jsonb, after_data jsonb) returns boolean
language plpgsql stable set search_path = ''
as $$
declare
  budget_id jsonb := to_jsonb(document_id);
begin
  return coalesce(case operation
    when 'get' then ((valuto_private.is_valid_budget_id(budget_id) = 'true'::jsonb)
      and valuto_private.actor() is not null
      and ((old_data is null
          and (budget_id #>> '{}') ~ ('(?p)\A(?:' || (to_jsonb((to_jsonb(('"^"'::jsonb #>> '{}') || (valuto_private.actor() #>> '{}')) #>> '{}') || ('"_([1-9]|1[0-2])_[0-9]{4}$"'::jsonb #>> '{}')) #>> '{}') || ')\Z'))
        or (old_data is not null
          and (old_data -> 'ownerId') = valuto_private.actor())))
    when 'list' then (valuto_private.actor() is not null
      and (old_data -> 'ownerId') = valuto_private.actor())
    when 'create' then ((valuto_private.verified() = 'true'::jsonb)
      and (valuto_private.is_valid_budget_id(budget_id) = 'true'::jsonb)
      and (valuto_private.is_valid_budget(new_data) = 'true'::jsonb)
      and (new_data -> 'id') = budget_id
      and budget_id = to_jsonb((to_jsonb((to_jsonb((to_jsonb((valuto_private.actor() #>> '{}') || ('"_"'::jsonb #>> '{}')) #>> '{}') || (to_jsonb(((new_data -> 'month') #>> '{}')) #>> '{}')) #>> '{}') || ('"_"'::jsonb #>> '{}')) #>> '{}') || (to_jsonb(((new_data -> 'year') #>> '{}')) #>> '{}')))
    when 'update' then ((valuto_private.verified() = 'true'::jsonb)
      and (valuto_private.is_valid_budget_id(budget_id) = 'true'::jsonb)
      and (valuto_private.is_valid_budget(new_data) = 'true'::jsonb)
      and (old_data -> 'ownerId') = valuto_private.actor()
      and (new_data -> 'id') = (old_data -> 'id')
      and (new_data -> 'ownerId') = (old_data -> 'ownerId')
      and (new_data -> 'spaceType') = (old_data -> 'spaceType')
      and (new_data -> 'month') = (old_data -> 'month')
      and (new_data -> 'year') = (old_data -> 'year')
      and ((valuto_private.json_diff(new_data, old_data) -> 'affectedKeys')) <@ (jsonb_build_array('"amount"'::jsonb)))
    when 'delete' then ('false'::jsonb = 'true'::jsonb)
    else false end, false);
end;
$$;

create function valuto_private.rules_expenses(operation text, parent_id text, document_id text, old_data jsonb, new_data jsonb, after_data jsonb) returns boolean
language plpgsql stable set search_path = ''
as $$
declare
  expense_id jsonb := to_jsonb(document_id);
begin
  return coalesce(case operation
    when 'get' then ((valuto_private.is_valid_id(expense_id) = 'true'::jsonb)
      and valuto_private.actor() is not null
      and old_data is not null
      and ((old_data -> 'userId') = valuto_private.actor()
        or ((old_data -> 'spaceType') = '"FAMILY"'::jsonb
          and (valuto_private.is_family_member((old_data -> 'familyId')) = 'true'::jsonb))))
    when 'list' then (valuto_private.actor() is not null
      and ((old_data -> 'userId') = valuto_private.actor()
        or (valuto_private.is_family_list_member((old_data -> 'familyId')) = 'true'::jsonb)))
    when 'create' then ((valuto_private.verified() = 'true'::jsonb)
      and (valuto_private.is_valid_id(expense_id) = 'true'::jsonb)
      and (valuto_private.is_valid_expense(new_data) = 'true'::jsonb)
      and (new_data -> 'id') = expense_id
      and (new_data -> 'createdAt') = valuto_private.request_time()
      and (((new_data -> 'spaceType') = '"PERSONAL"'::jsonb
          and (new_data -> 'familyId') = '""'::jsonb)
        or ((new_data -> 'spaceType') = '"FAMILY"'::jsonb
          and (valuto_private.is_family_member((new_data -> 'familyId')) = 'true'::jsonb))))
    when 'update' then ((valuto_private.verified() = 'true'::jsonb)
      and (valuto_private.is_valid_id(expense_id) = 'true'::jsonb)
      and (valuto_private.is_valid_expense(new_data) = 'true'::jsonb)
      and (old_data -> 'userId') = valuto_private.actor()
      and (new_data -> 'id') = (old_data -> 'id')
      and (new_data -> 'userId') = (old_data -> 'userId')
      and (new_data -> 'spaceType') = (old_data -> 'spaceType')
      and (new_data -> 'familyId') = (old_data -> 'familyId')
      and (new_data -> 'createdAt') = (old_data -> 'createdAt')
      and ((valuto_private.json_diff(new_data, old_data) -> 'affectedKeys')) <@ (jsonb_build_array('"categoryId"'::jsonb, '"categoryName"'::jsonb, '"categoryEmoji"'::jsonb, '"amount"'::jsonb, '"note"'::jsonb, '"month"'::jsonb, '"year"'::jsonb, '"spentAt"'::jsonb, '"paymentMethod"'::jsonb)))
    when 'delete' then ((valuto_private.verified() = 'true'::jsonb)
      and (valuto_private.is_valid_id(expense_id) = 'true'::jsonb)
      and (old_data -> 'userId') = valuto_private.actor())
    else false end, false);
end;
$$;

create function valuto_private.permits(collection_name text, operation text, parent_id text, document_id text, old_data jsonb, new_data jsonb, after_data jsonb) returns boolean
language sql stable set search_path = ''
as $$
  select case collection_name
    when 'publicProfiles' then valuto_private.rules_public_profiles(operation, parent_id, document_id, old_data, new_data, after_data)
    when 'usernames' then valuto_private.rules_usernames(operation, parent_id, document_id, old_data, new_data, after_data)
    when 'users' then valuto_private.rules_users(operation, parent_id, document_id, old_data, new_data, after_data)
    when 'categories' then valuto_private.rules_categories(operation, parent_id, document_id, old_data, new_data, after_data)
    when 'reminders' then valuto_private.rules_reminders(operation, parent_id, document_id, old_data, new_data, after_data)
    when 'plans' then valuto_private.rules_plans(operation, parent_id, document_id, old_data, new_data, after_data)
    when 'incomes' then valuto_private.rules_incomes(operation, parent_id, document_id, old_data, new_data, after_data)
    when 'categoryBudgets' then valuto_private.rules_category_budgets(operation, parent_id, document_id, old_data, new_data, after_data)
    when 'splits' then valuto_private.rules_splits(operation, parent_id, document_id, old_data, new_data, after_data)
    when 'vaults' then valuto_private.rules_vaults(operation, parent_id, document_id, old_data, new_data, after_data)
    when 'netWorthItems' then valuto_private.rules_net_worth_items(operation, parent_id, document_id, old_data, new_data, after_data)
    when 'templates' then valuto_private.rules_templates(operation, parent_id, document_id, old_data, new_data, after_data)
    when 'trips' then valuto_private.rules_trips(operation, parent_id, document_id, old_data, new_data, after_data)
    when 'receipts' then valuto_private.rules_receipts(operation, parent_id, document_id, old_data, new_data, after_data)
    when 'families' then valuto_private.rules_families(operation, parent_id, document_id, old_data, new_data, after_data)
    when 'joinRequests' then valuto_private.rules_join_requests(operation, parent_id, document_id, old_data, new_data, after_data)
    when 'budgets' then valuto_private.rules_budgets(operation, parent_id, document_id, old_data, new_data, after_data)
    when 'expenses' then valuto_private.rules_expenses(operation, parent_id, document_id, old_data, new_data, after_data)
    else false end;
$$;


-- Public API. Exact reads are separate from collection listing because the
-- legacy rules allow certain lookups that must never become directory queries.
create function valuto_private.check_path(collection_name text, parent_id text, document_id text) returns void
language plpgsql immutable set search_path = ''
as $$
begin
  if collection_name is null or parent_id is null or document_id is null or
     document_id !~ '^[A-Za-z0-9_-]{1,150}$' or
     (case when collection_name in ('users', 'publicProfiles', 'usernames', 'families', 'budgets', 'expenses')
       then parent_id <> ''
       else parent_id !~ '^[A-Za-z0-9_-]{1,128}$'
     end) then
    raise exception 'Invalid document path' using errcode = '22023';
  end if;
end;
$$;

create function public.valuto_get(target_collection text, target_parent text, target_id text) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  found_row valuto_private.documents%rowtype;
begin
  perform valuto_private.check_path(target_collection, target_parent, target_id);
  select d.* into found_row from valuto_private.documents d
  where (d.collection_name, d.parent_id, d.document_id) = (target_collection, target_parent, target_id);

  if not valuto_private.permits(target_collection, 'get', target_parent, target_id, found_row.data, null, '{}'::jsonb) then
    raise exception 'permission-denied' using errcode = '42501';
  end if;
  if found_row.data is null then return null; end if;
  return jsonb_build_object('id', found_row.document_id, 'data', found_row.data, 'revision', found_row.revision::text);
end;
$$;

create function public.valuto_list(
  target_collection text, target_parent text, filter_key text, filter_value jsonb, result_limit integer
) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  caller_id text := auth.uid()::text;
  scoped boolean;
begin
  scoped := case target_collection
    when 'families' then target_parent = '' and filter_key = 'members' and filter_value = to_jsonb(caller_id)
    when 'budgets' then target_parent = '' and filter_key = 'ownerId' and filter_value = to_jsonb(caller_id)
    when 'expenses' then target_parent = '' and (
      (filter_key = 'userId' and filter_value = to_jsonb(caller_id)) or
      (filter_key = 'familyId' and valuto_private.is_family_list_member(filter_value) = 'true'::jsonb)
    )
    when 'joinRequests' then filter_key is null
      and valuto_private.permits(target_collection, 'list', target_parent, '', null, null, '{}'::jsonb)
    when 'incomes' then target_parent = caller_id and (
      filter_key is null or (filter_key = 'year' and jsonb_typeof(filter_value) = 'number')
    )
    when 'users' then false
    when 'publicProfiles' then false
    when 'usernames' then false
    else target_parent = caller_id and filter_key is null
      and valuto_private.permits(target_collection, 'list', target_parent, '', null, null, '{}'::jsonb)
  end;
  if caller_id is null or not coalesce(scoped, false) then
    raise exception 'permission-denied' using errcode = '42501';
  end if;

  return (
    select coalesce(jsonb_agg(jsonb_build_object(
      'id', items.document_id, 'data', items.data, 'revision', items.revision::text
    ) order by items.document_id), '[]'::jsonb)
    from (
      select d.document_id, d.data, d.revision from valuto_private.documents d
      where d.collection_name = target_collection and d.parent_id = target_parent
        and case filter_key
          when 'members' then (d.data -> 'members') @> jsonb_build_array(filter_value)
          when 'ownerId' then d.data ->> 'ownerId' = filter_value #>> '{}'
          when 'userId' then d.data ->> 'userId' = filter_value #>> '{}'
          when 'familyId' then d.data ->> 'familyId' = filter_value #>> '{}'
          when 'year' then d.data -> 'year' = filter_value
          else filter_key is null
        end
        and valuto_private.permits(target_collection, 'list', target_parent, d.document_id, d.data, null, '{}'::jsonb)
      order by d.document_id
      limit least(greatest(coalesce(result_limit, 100), 1), 1000)
    ) items
  );
end;
$$;

create function valuto_private.apply_patch(base jsonb, patch jsonb, is_update boolean) returns jsonb
language plpgsql stable set search_path = ''
as $$
declare
  entry record;
  field_path text[];
  field_value jsonb;
  current_array jsonb;
begin
  if jsonb_typeof(patch) is distinct from 'object' then
    raise exception 'Invalid document data' using errcode = '22023';
  end if;
  for entry in select key, value from jsonb_each(patch) loop
    field_path := string_to_array(entry.key, '.');
    if cardinality(field_path) not between 1 and 2
       or entry.key !~ '^[A-Za-z0-9_-]+([.][A-Za-z0-9_-]+)?$'
       or (not is_update and cardinality(field_path) <> 1) then
      raise exception 'Invalid field path' using errcode = '22023';
    end if;
    field_value := entry.value;
    case field_value ->> '$valuto'
      when 'timestamp' then field_value := valuto_private.request_time();
      when 'delete' then
        base := base #- field_path;
        continue;
      when 'union', 'remove' then
        if jsonb_typeof(field_value -> 'items') is distinct from 'array' then
          raise exception 'Invalid array operation' using errcode = '22023';
        end if;
        current_array := base #> field_path;
        if jsonb_typeof(current_array) is distinct from 'array' then current_array := '[]'; end if;
        if field_value ->> '$valuto' = 'union' then
          select current_array || coalesce(jsonb_agg(item order by ordinal), '[]'::jsonb)
          into field_value
          from jsonb_array_elements(field_value -> 'items') with ordinality as items(item, ordinal)
          where not current_array @> jsonb_build_array(item);
        else
          select coalesce(jsonb_agg(item order by ordinal), '[]'::jsonb)
          into field_value
          from jsonb_array_elements(current_array) with ordinality as items(item, ordinal)
          where not (field_value -> 'items') @> jsonb_build_array(item);
        end if;
      else null;
    end case;
    if cardinality(field_path) = 2 and jsonb_typeof(base -> field_path[1]) is distinct from 'object' then
      base := jsonb_set(base, field_path[1:1], '{}');
    end if;
    base := jsonb_set(base, field_path, field_value);
  end loop;
  return base;
end;
$$;

create function public.valuto_commit(changes jsonb, expected_reads jsonb default '[]') returns void
language plpgsql security definer set search_path = ''
as $$
declare
  item jsonb;
  change_operation text;
  change_collection text;
  change_parent text;
  change_id text;
  change_path text;
  stored_data jsonb;
  next_data jsonb;
  stored_revision text;
  after_data jsonb := '{}';
  pending jsonb := '[]';
begin
  if jsonb_typeof(changes) is distinct from 'array' or jsonb_typeof(expected_reads) is distinct from 'array' then
    raise exception 'Invalid batch' using errcode = '22023';
  end if;
  if jsonb_array_length(changes) > 50 or jsonb_array_length(expected_reads) > 50 then
    raise exception 'Batch exceeds 50 documents' using errcode = '22023';
  end if;
  if valuto_private.verified() is distinct from 'true'::jsonb then
    raise exception 'permission-denied: verify your email before saving' using errcode = '42501';
  end if;

  -- Serialize short writes so membership checks, get-after rules and
  -- compare-and-swap transaction reads see a consistent database state.
  perform pg_advisory_xact_lock(69245178234);

  for item in select value from jsonb_array_elements(expected_reads) loop
    change_collection := item ->> 'collection';
    change_parent := item ->> 'parent';
    change_id := item ->> 'id';
    perform valuto_private.check_path(change_collection, change_parent, change_id);
    select d.data, d.revision::text into stored_data, stored_revision
    from valuto_private.documents d where (d.collection_name, d.parent_id, d.document_id) =
      (change_collection, change_parent, change_id);
    if not valuto_private.permits(change_collection, 'get', change_parent, change_id, stored_data, null, '{}'::jsonb) then
      raise exception 'permission-denied' using errcode = '42501';
    end if;
    if stored_revision is distinct from item ->> 'revision' then
      raise exception 'Document changed. Retry the transaction.' using errcode = '40001';
    end if;
  end loop;

  for item in select value from jsonb_array_elements(changes) loop
    change_operation := item ->> 'operation';
    change_collection := item ->> 'collection';
    change_parent := item ->> 'parent';
    change_id := item ->> 'id';
    perform valuto_private.check_path(change_collection, change_parent, change_id);
    change_path := concat_ws('/', change_collection, nullif(change_parent, ''), change_id);
    if after_data ? change_path then
      raise exception 'Duplicate document in batch' using errcode = '22023';
    end if;
    select d.data into stored_data from valuto_private.documents d
    where (d.collection_name, d.parent_id, d.document_id) = (change_collection, change_parent, change_id);
    case change_operation
      when 'delete' then next_data := null;
      when 'update' then
        if stored_data is null then
          raise exception 'permission-denied: document missing or inaccessible' using errcode = '42501';
        end if;
        next_data := valuto_private.apply_patch(stored_data, item -> 'data', true);
      when 'set' then
        change_operation := case when stored_data is null then 'create' else 'update' end;
        next_data := valuto_private.apply_patch('{}', item -> 'data', false);
      else raise exception 'Invalid document operation' using errcode = '22023';
    end case;

    after_data := after_data || jsonb_build_object(change_path, next_data);
    pending := pending || jsonb_build_array(item || jsonb_build_object(
      'operation', change_operation, 'before', stored_data, 'after', next_data
    ));
  end loop;

  -- Validate every write against the same pre-write and post-write data.
  for item in select value from jsonb_array_elements(pending) loop
    if not valuto_private.permits(item ->> 'collection', item ->> 'operation',
      item ->> 'parent', item ->> 'id', nullif(item -> 'before', 'null'), nullif(item -> 'after', 'null'), after_data) then
      raise exception 'permission-denied' using errcode = '42501';
    end if;
  end loop;
  for item in select value from jsonb_array_elements(pending) loop
    change_operation := item ->> 'operation';
    change_collection := item ->> 'collection';
    change_parent := item ->> 'parent';
    change_id := item ->> 'id';
    if change_operation = 'delete' then
      delete from valuto_private.documents d where (d.collection_name, d.parent_id, d.document_id) =
        (change_collection, change_parent, change_id);
    elsif change_operation = 'create' then
      insert into valuto_private.documents (collection_name, parent_id, document_id, data)
      values (change_collection, change_parent, change_id, item -> 'after');
    else
      update valuto_private.documents d set data = item -> 'after', revision = default
      where (d.collection_name, d.parent_id, d.document_id) = (change_collection, change_parent, change_id);
    end if;
  end loop;
end;
$$;

revoke all on all functions in schema valuto_private from public, anon, authenticated;
revoke all on function public.valuto_get(text, text, text) from public, anon, authenticated;
revoke all on function public.valuto_list(text, text, text, jsonb, integer) from public, anon, authenticated;
revoke all on function public.valuto_commit(jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.valuto_get(text, text, text) to authenticated;
grant execute on function public.valuto_list(text, text, text, jsonb, integer) to authenticated;
grant execute on function public.valuto_commit(jsonb, jsonb) to authenticated;
