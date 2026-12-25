-- worker_commission_invoice_numbering.test.sql
-- Requires deferred package 20261222223000_commission_invoice_numbering.sql.
-- Apply that package on the test database before running this file.
-- Hosted runners that cannot follow \ir should skip that include after the
-- package is already applied. Roll the transaction back so series counters
-- and fixture rows are not left behind.
-- Does not backfill or renumber historical invoices.

begin;

select plan(18);

\ir ../deferred_migrations/20261222223000_commission_invoice_numbering.sql

update public.worker_invoice_number_series
set next_value = 1000, updated_at = now();

update public.worker_invoice_numbering_config
set live_series_key = 'production', updated_at = now()
where singleton;

select is(
  public.allocate_worker_invoice_number('production'),
  'BH-INV-1000',
  '1. first production number is BH-INV-1000'
);

select is(
  public.allocate_worker_invoice_number('production'),
  'BH-INV-1001',
  '2. subsequent production number is BH-INV-1001'
);

select is(
  public.allocate_worker_invoice_number('test'),
  'TEST-BH-INV-1000',
  '3. first test number is independent TEST-BH-INV-1000'
);

select is(
  public.allocate_worker_invoice_number('test'),
  'TEST-BH-INV-1001',
  '4. subsequent test number is TEST-BH-INV-1001'
);

select is(
  (select next_value from public.worker_invoice_number_series where series_key = 'production'),
  1002::bigint,
  '5. production counter advanced independently of the test series'
);

update public.worker_invoice_numbering_config
set live_series_key = 'test', updated_at = now()
where singleton;

select is(
  public.next_worker_invoice_number(),
  'TEST-BH-INV-1002',
  '6. live Test issuance uses the Test series'
);

update public.worker_invoice_numbering_config
set live_series_key = 'production', updated_at = now()
where singleton;

select is(
  public.next_worker_invoice_number(),
  'BH-INV-1002',
  '7. live production issuance uses the production series'
);

select is(
  public.next_sandbox_worker_invoice_number(),
  'TEST-BH-INV-1003',
  '8. sandbox issuance always uses the Test series'
);

select throws_ok(
  $$select public.allocate_worker_invoice_number('annual')$$,
  'INVALID_INVOICE_NUMBER_SERIES',
  '9. unknown series keys are rejected'
);

select ok(
  (select prosecdef from pg_proc where proname = 'allocate_worker_invoice_number'),
  '10. allocator is security definer'
);

select ok(
  pg_get_functiondef('public.allocate_worker_invoice_number(text)'::regprocedure)
    like '%update public.worker_invoice_number_series%',
  '11. allocation updates the locked series row rather than MAX(number)+1'
);

select ok(
  pg_get_functiondef('public.create_financial_snapshot(uuid)'::regprocedure)
    like '%on conflict (timesheet_id) do nothing%',
  '12. retrying the same timesheet still returns the existing invoice'
);

select ok(
  pg_get_functiondef('public.create_financial_snapshot(uuid)'::regprocedure)
    like '%pg_advisory_xact_lock%',
  '13. issuance locks the timesheet before allocating a number'
);

select ok(
  pg_get_functiondef('public.next_worker_invoice_number()'::regprocedure)
    not like '%WCI-%',
  '14. new live issuance no longer generates WCI numbers'
);

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values (
  '00000000-0000-0000-0000-000000000000',
  'c1111111-1111-1111-1111-111111111111',
  'authenticated', 'authenticated', 'cin-worker@test.local', 'x',
  now(), '{"provider":"email","providers":["email"]}'::jsonb,
  '{"full_name":"CIN Worker"}'::jsonb, now(), now()
)
on conflict (id) do nothing;

insert into public.profiles (id, full_name)
values ('c1111111-1111-1111-1111-111111111111', 'CIN Worker')
on conflict (id) do nothing;

insert into public.organizations (id, legal_name, display_name, slug, status)
values (
  'c0c0c0c0-c0c0-c0c0-c0c0-c0c0c0c0c0c0',
  'CIN Hospital Ltd', 'CIN Hospital', 'cin-hospital-test', 'active'
)
on conflict (id) do nothing;

insert into public.worker_profiles (user_id, worker_role, onboarding_status)
values ('c1111111-1111-1111-1111-111111111111', 'registered_nurse', 'completed')
on conflict (user_id) do nothing;

insert into public.locations (id, organization_id, name)
values (
  'c0c0c0c0-c0c0-c0c0-c0c0-c0c0c0c00001',
  'c0c0c0c0-c0c0-c0c0-c0c0-c0c0c0c0c0c0',
  'CIN Ward'
)
on conflict (id) do nothing;

insert into public.shifts (
  id, organization_id, location_id, required_role,
  starts_at, ends_at, break_minutes, rate_minor, currency, status, acceptance_deadline, title
) values
(
  'c0c0c0c0-c0c0-c0c0-c0c0-c0c0c0c00010',
  'c0c0c0c0-c0c0-c0c0-c0c0-c0c0c0c0c0c0',
  'c0c0c0c0-c0c0-c0c0-c0c0-c0c0c0c00001',
  'registered_nurse',
  now() + interval '2 days', now() + interval '2 days 8 hours',
  30, 2500, 'EUR', 'filled', now() + interval '1 day', 'CIN RN Shift'
),
(
  'c0c0c0c0-c0c0-c0c0-c0c0-c0c0c0c00011',
  'c0c0c0c0-c0c0-c0c0-c0c0-c0c0c0c0c0c0',
  'c0c0c0c0-c0c0-c0c0-c0c0-c0c0c0c00001',
  'registered_nurse',
  now() + interval '3 days', now() + interval '3 days 8 hours',
  30, 2500, 'EUR', 'filled', now() + interval '1 day', 'CIN RN Shift 2'
),
(
  'c0c0c0c0-c0c0-c0c0-c0c0-c0c0c0c00012',
  'c0c0c0c0-c0c0-c0c0-c0c0-c0c0c0c0c0c0',
  'c0c0c0c0-c0c0-c0c0-c0c0-c0c0c0c00001',
  'registered_nurse',
  now() + interval '4 days', now() + interval '4 days 8 hours',
  30, 2500, 'EUR', 'filled', now() + interval '1 day', 'CIN RN Shift 3'
)
on conflict (id) do nothing;

select set_config('bridgehive.allow_assignment_write', 'on', true);
insert into public.shift_assignments (id, shift_id, worker_id, status, accepted_at, check_in_at, check_out_at)
values
(
  'c0c0c0c0-c0c0-c0c0-c0c0-c0c0c0c00020',
  'c0c0c0c0-c0c0-c0c0-c0c0-c0c0c0c00010',
  'c1111111-1111-1111-1111-111111111111',
  'checked_out', now(), now() - interval '8 hours', now()
),
(
  'c0c0c0c0-c0c0-c0c0-c0c0-c0c0c0c00021',
  'c0c0c0c0-c0c0-c0c0-c0c0-c0c0c0c00011',
  'c1111111-1111-1111-1111-111111111111',
  'checked_out', now(), now() - interval '8 hours', now()
),
(
  'c0c0c0c0-c0c0-c0c0-c0c0-c0c0c0c00022',
  'c0c0c0c0-c0c0-c0c0-c0c0-c0c0c0c00012',
  'c1111111-1111-1111-1111-111111111111',
  'checked_out', now(), now() - interval '8 hours', now()
)
on conflict (id) do nothing;
select set_config('bridgehive.allow_assignment_write', 'off', true);

insert into public.timesheets (id, assignment_id, submitted_minutes, break_minutes, status, submitted_at)
values
(
  'c0c0c0c0-c0c0-c0c0-c0c0-c0c0c0c00030',
  'c0c0c0c0-c0c0-c0c0-c0c0-c0c0c0c00020',
  450, 30, 'approved', now()
),
(
  'c0c0c0c0-c0c0-c0c0-c0c0-c0c0c0c00031',
  'c0c0c0c0-c0c0-c0c0-c0c0-c0c0c0c00021',
  450, 30, 'approved', now()
),
(
  'c0c0c0c0-c0c0-c0c0-c0c0-c0c0c0c00032',
  'c0c0c0c0-c0c0-c0c0-c0c0-c0c0c0c00022',
  450, 30, 'approved', now()
)
on conflict (assignment_id) do update
set status = 'approved', submitted_minutes = excluded.submitted_minutes;

select set_config('bridgehive.allow_invoice_transition', 'on', true);
insert into public.worker_commission_invoices (
  invoice_number, worker_id, assignment_id, timesheet_id, organization_id,
  currency, approved_minutes, rate_minor, gross_amount_minor,
  commission_rate_bps, commission_amount_minor, status, issued_at, due_at
) values
(
  'WCI-2026-000099',
  'c1111111-1111-1111-1111-111111111111',
  'c0c0c0c0-c0c0-c0c0-c0c0-c0c0c0c00020',
  'c0c0c0c0-c0c0-c0c0-c0c0-c0c0c0c00030',
  'c0c0c0c0-c0c0-c0c0-c0c0-c0c0c0c0c0c0',
  'EUR', 450, 2500, 18750, 1700, 3188, 'open', now(), now() + interval '10 days'
),
(
  'BH-INV-1099',
  'c1111111-1111-1111-1111-111111111111',
  'c0c0c0c0-c0c0-c0c0-c0c0-c0c0c0c00021',
  'c0c0c0c0-c0c0-c0c0-c0c0-c0c0c0c00031',
  'c0c0c0c0-c0c0-c0c0-c0c0-c0c0c0c0c0c0',
  'EUR', 450, 2500, 18750, 1700, 3188, 'void', now(), now() + interval '10 days'
);
select set_config('bridgehive.allow_invoice_transition', 'off', true);

select is(
  (select invoice_number from public.worker_commission_invoices
   where timesheet_id = 'c0c0c0c0-c0c0-c0c0-c0c0-c0c0c0c00030'),
  'WCI-2026-000099',
  '15. historical WCI numbers remain stored and searchable'
);

select throws_ok(
  $$
    update public.worker_commission_invoices
    set invoice_number = 'BH-INV-9999'
    where invoice_number = 'WCI-2026-000099'
  $$,
  'INVOICE_SNAPSHOT_IMMUTABLE',
  '16. issued invoice numbers stay immutable'
);

select is(
  (select invoice_number from public.worker_commission_invoices
   where timesheet_id = 'c0c0c0c0-c0c0-c0c0-c0c0-c0c0c0c00031'),
  'BH-INV-1099',
  '17. voided invoices keep their issued number'
);

select throws_ok(
  $$
    insert into public.worker_commission_invoices (
      invoice_number, worker_id, assignment_id, timesheet_id, organization_id,
      currency, approved_minutes, rate_minor, gross_amount_minor,
      commission_rate_bps, commission_amount_minor, status, issued_at, due_at
    ) values (
      'BH-INV-1099',
      'c1111111-1111-1111-1111-111111111111',
      'c0c0c0c0-c0c0-c0c0-c0c0-c0c0c0c00022',
      'c0c0c0c0-c0c0-c0c0-c0c0-c0c0c0c00032',
      'c0c0c0c0-c0c0-c0c0-c0c0-c0c0c0c0c0c0',
      'EUR', 450, 2500, 18750, 1700, 3188, 'open', now(), now() + interval '10 days'
    )
  $$,
  '23505',
  'duplicate key value violates unique constraint "worker_commission_invoices_number_unique"',
  '18. issued numbers are unique and never recycled'
);

select * from finish();
rollback;
