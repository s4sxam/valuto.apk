-- Keep privileged implementations outside the API schema. The invoker
-- wrappers only delegate to operations that enforce the caller's rule checks.
alter function public.valuto_get(text, text, text) set schema valuto_private;
alter function public.valuto_list(text, text, text, jsonb, integer) set schema valuto_private;
alter function public.valuto_commit(jsonb, jsonb) set schema valuto_private;

grant usage on schema valuto_private to authenticated;

create policy documents_deny_direct_access on valuto_private.documents
as restrictive for all to public
using (false) with check (false);

create function public.valuto_get(target_collection text, target_parent text, target_id text) returns jsonb
language sql stable security invoker set search_path = ''
as $$
  select valuto_private.valuto_get(target_collection, target_parent, target_id);
$$;

create function public.valuto_list(
  target_collection text, target_parent text, filter_key text, filter_value jsonb, result_limit integer
) returns jsonb
language sql stable security invoker set search_path = ''
as $$
  select valuto_private.valuto_list(target_collection, target_parent, filter_key, filter_value, result_limit);
$$;

create function public.valuto_commit(changes jsonb, expected_reads jsonb default '[]') returns void
language sql security invoker set search_path = ''
as $$
  select valuto_private.valuto_commit(changes, expected_reads);
$$;

revoke all on function public.valuto_get(text, text, text) from public, anon, authenticated;
revoke all on function public.valuto_list(text, text, text, jsonb, integer) from public, anon, authenticated;
revoke all on function public.valuto_commit(jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.valuto_get(text, text, text) to authenticated;
grant execute on function public.valuto_list(text, text, text, jsonb, integer) to authenticated;
grant execute on function public.valuto_commit(jsonb, jsonb) to authenticated;
