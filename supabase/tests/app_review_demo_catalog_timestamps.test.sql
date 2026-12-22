-- App Review demo catalog timestamps must be ISO-8601 with an explicit offset.
-- Covers Postgres text crash format, ISO output, nulls, and instant preservation.

begin;

select plan(14);

create extension if not exists pgtap with schema extensions;

select is(
  ('2026-12-22 15:40:00.123456+02'::timestamptz)::text like '% %',
  true,
  'reported Postgres timestamptz text uses a space separator'
);

select is(
  public.app_review_demo_iso8601('2026-12-22 15:40:00.123456+02'::timestamptz),
  '2026-12-22T13:40:00.123456+00:00',
  'ISO helper preserves the instant of a non-UTC offset'
);

select is(
  public.app_review_demo_iso8601('2026-12-22T13:40:00.123456+00:00'::timestamptz),
  '2026-12-22T13:40:00.123456+00:00',
  'ISO helper keeps an already-UTC instant'
);

select is(
  public.app_review_demo_iso8601_utc_naive('2026-12-29 13:37:00.123456'::timestamp),
  '2026-12-29T13:37:00.123456+00:00',
  'naive UTC wall-clock values keep the same UTC instant'
);

select is(
  extract(
    epoch from public.app_review_demo_iso8601('2026-12-22 15:40:00.123456+02'::timestamptz)::timestamptz
  ),
  extract(epoch from '2026-12-22 15:40:00.123456+02'::timestamptz),
  'ISO helper output parses back to the original instant'
);

select is(
  public.app_review_demo_iso8601(null),
  null,
  'null timestamptz stays null'
);

select is(
  public.app_review_demo_iso8601_utc_naive(null),
  null,
  'null naive timestamp stays null'
);

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  (
    '00000000-0000-0000-0000-000000000000',
    'adc00001-0000-4000-8000-000000000001',
    'authenticated', 'authenticated', 'adc-super@test.local', 'x',
    now(), '{"provider":"email","providers":["email"]}'::jsonb,
    '{"full_name":"ADC Super"}'::jsonb, now(), now()
  ),
  (
    '00000000-0000-0000-0000-000000000000',
    'adc00001-0000-4000-8000-000000000003',
    'authenticated', 'authenticated', 'adc-worker@test.local', 'x',
    now(), '{"provider":"email","providers":["email"]}'::jsonb,
    '{"full_name":"ADC Worker"}'::jsonb, now(), now()
  )
on conflict (id) do nothing;

insert into public.profiles (id, full_name, account_status) values
  ('adc00001-0000-4000-8000-000000000001', 'ADC Super', 'active'),
  ('adc00001-0000-4000-8000-000000000003', 'ADC Worker', 'active')
on conflict (id) do update set account_status = excluded.account_status;

insert into public.platform_admin_roles (user_id, role) values
  ('adc00001-0000-4000-8000-000000000001', 'platform_super_admin')
on conflict (user_id) do update set role = excluded.role;

insert into public.worker_profiles (user_id, worker_role, onboarding_status)
values ('adc00001-0000-4000-8000-000000000003', 'registered_nurse', 'completed')
on conflict (user_id) do nothing;

create or replace function pg_temp.auth_as(p_uid uuid)
returns void
language plpgsql
as $$
begin
  perform set_config(
    'request.jwt.claims',
    json_build_object(
      'sub', p_uid::text,
      'role', 'authenticated',
      'aud', 'authenticated'
    )::text,
    true
  );
  perform set_config('request.jwt.claim.sub', p_uid::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  execute 'set local role authenticated';
end;
$$;

reset role;
select pg_temp.auth_as('adc00001-0000-4000-8000-000000000001');
select public.set_worker_app_review_demo(
  'adc00001-0000-4000-8000-000000000003',
  true,
  'catalog timestamp test'
);

reset role;
select pg_temp.auth_as('adc00001-0000-4000-8000-000000000003');

select ok(
  (
    select (public.get_app_review_demo_catalog() -> 'shift' ->> 'starts_at')
      ~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?\+00:00$'
  ),
  'catalog shift starts_at is ISO-8601 with explicit offset'
);

select ok(
  (
    select (public.get_app_review_demo_catalog() -> 'ended_shift' ->> 'ends_at')
      ~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?\+00:00$'
  ),
  'catalog ended shift ends_at is ISO-8601 with explicit offset'
);

select ok(
  (
    select (public.get_app_review_demo_catalog() -> 'invoice' ->> 'due_at')
      ~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?\+00:00$'
  ),
  'catalog unpaid invoice due_at is ISO-8601 with explicit offset'
);

select is(
  (
    select public.get_app_review_demo_catalog() -> 'invoice' ->> 'paid_at'
  ),
  null,
  'unpaid invoice paid_at stays null'
);

select ok(
  (
    select (public.get_app_review_demo_catalog() -> 'paid_invoice' ->> 'paid_at')
      ~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?\+00:00$'
  ),
  'catalog paid invoice paid_at is ISO-8601 with explicit offset'
);

select ok(
  (
    select (public.get_app_review_demo_catalog() -> 'conversation' ->> 'last_message_at')
      ~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?\+00:00$'
  ),
  'catalog conversation last_message_at is ISO-8601 with explicit offset'
);

select ok(
  (
    select bool_and(
      (item ->> 'created_at') ~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?\+00:00$'
    )
    from jsonb_array_elements(
      public.get_app_review_demo_catalog() -> 'notifications'
    ) as item
  ),
  'catalog notification created_at values are ISO-8601 with explicit offset'
);

select * from finish();
rollback;
