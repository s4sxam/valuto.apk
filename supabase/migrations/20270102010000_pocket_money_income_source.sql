-- Allow 'POCKET_MONEY' as a valid income source (personal salary / allowance).
create or replace function valuto_private.is_valid_income(data jsonb) returns jsonb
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
      or (data -> 'source') = '"POCKET_MONEY"'::jsonb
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
