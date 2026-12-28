-- Rollback for 20261222223000_commission_invoice_numbering.sql
-- Restores the previous WCI / random TEST generators for newly issued invoices.
-- Restores create_financial_snapshot without the numbering advisory lock.
-- Does not renumber invoices already issued as BH-INV-* or TEST-BH-INV-*.
-- Do not apply without explicit approval.

create or replace function public.next_worker_invoice_number()
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_seq bigint;
begin
  v_seq := nextval('public.worker_invoice_number_seq');
  return 'WCI-' || to_char(timezone('UTC', now()), 'YYYY') || '-' || lpad(v_seq::text, 6, '0');
end;
$$;

revoke all on function public.next_worker_invoice_number() from public;

create or replace function public.create_worker_sandbox_invoice(
  p_worker_id uuid,
  p_commission_amount_minor integer,
  p_currency text default 'EUR',
  p_gross_amount_minor integer default null,
  p_commission_rate_bps integer default 1700,
  p_notes text default null
)
returns public.worker_sandbox_commission_invoices
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row public.worker_sandbox_commission_invoices;
  v_gross integer;
  v_rate integer;
  v_number text;
  v_issued timestamptz := timezone('utc', now());
begin
  if auth.uid() is null then
    raise exception 'NOT_AUTHENTICATED';
  end if;

  if not public.is_platform_admin(auth.uid()) then
    raise exception 'NOT_AUTHORIZED';
  end if;

  if not public.is_payment_sandbox_tester_worker(p_worker_id) then
    raise exception 'WORKER_NOT_PAYMENT_SANDBOX_TESTER';
  end if;

  if coalesce(
    (select is_app_review_demo from public.worker_profiles where user_id = p_worker_id),
    false
  ) then
    raise exception 'APP_REVIEW_DEMO_FORBIDDEN';
  end if;

  if p_commission_amount_minor is null or p_commission_amount_minor <= 0 then
    raise exception 'INVALID_AMOUNT';
  end if;

  v_rate := coalesce(p_commission_rate_bps, 1700);
  v_gross := coalesce(
    p_gross_amount_minor,
    case when v_rate > 0 then round(p_commission_amount_minor::numeric * 10000 / v_rate)::integer else p_commission_amount_minor end
  );

  v_number := 'TEST-' || to_char(v_issued, 'YYMMDD') || '-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));

  insert into public.worker_sandbox_commission_invoices (
    invoice_number,
    worker_id,
    currency,
    gross_amount_minor,
    commission_rate_bps,
    commission_amount_minor,
    status,
    issued_at,
    due_at,
    label,
    created_by,
    notes
  )
  values (
    v_number,
    p_worker_id,
    upper(coalesce(nullif(trim(p_currency), ''), 'EUR')),
    v_gross,
    v_rate,
    p_commission_amount_minor,
    'open',
    v_issued,
    v_issued + interval '10 days',
    'TEST',
    auth.uid(),
    left(coalesce(p_notes, ''), 1000)
  )
  returning * into v_row;

  insert into public.worker_sandbox_invoice_events (
    invoice_id, event_type, actor_user_id, provider_data
  )
  values (
    v_row.id,
    'sandbox_invoice_created',
    auth.uid(),
    jsonb_build_object('invoice_number', v_row.invoice_number)
  );

  return v_row;
end;
$$;

revoke all on function public.create_worker_sandbox_invoice(uuid, integer, text, integer, integer, text) from public;
grant execute on function public.create_worker_sandbox_invoice(uuid, integer, text, integer, integer, text) to authenticated;

create or replace function public.create_financial_snapshot(p_assignment_id uuid)
returns public.payouts
language plpgsql
security definer
set search_path = public
as $$
declare
  v_assignment public.shift_assignments;
  v_shift public.shifts;
  v_ts public.timesheets;
  v_account public.payout_accounts;
  v_payout public.payouts;
  v_invoice public.worker_commission_invoices;
  v_rate_bps integer;
  v_due_days integer;
  v_gross integer;
  v_commission_amt integer;
  v_issued_at timestamptz;
  v_due_at timestamptz;
  v_org_name text;
begin
  if auth.uid() is null then
    raise exception 'NOT_AUTHENTICATED';
  end if;

  select * into v_assignment
  from public.shift_assignments
  where id = p_assignment_id;

  if not found then
    raise exception 'ASSIGNMENT_NOT_FOUND';
  end if;

  select * into v_payout from public.payouts where assignment_id = p_assignment_id;
  if found then
    return v_payout;
  end if;

  if v_assignment.status <> 'approved' then
    raise exception 'ASSIGNMENT_NOT_APPROVED';
  end if;

  select * into v_shift from public.shifts where id = v_assignment.shift_id;

  if not (
    public.has_org_role(
      v_shift.organization_id,
      array['org_admin'::public.org_role, 'org_scheduler'::public.org_role]
    )
    or public.is_platform_admin('platform_finance')
    or current_setting('bridgehive.allow_timesheet_review', true) = 'on'
  ) then
    raise exception 'NOT_AUTHORIZED';
  end if;

  select * into v_ts
  from public.timesheets
  where assignment_id = p_assignment_id
    and status = 'approved';

  if not found or v_ts.approved_minutes is null then
    raise exception 'APPROVED_TIMESHEET_REQUIRED';
  end if;

  -- Idempotent: invoice already exists for this timesheet
  select * into v_invoice
  from public.worker_commission_invoices
  where timesheet_id = v_ts.id;

  if found then
    select * into v_payout from public.payouts where assignment_id = p_assignment_id;
    if found then
      return v_payout;
    end if;
  end if;

  select * into v_account
  from public.payout_accounts
  where worker_id = v_assignment.worker_id
    and status = 'verified';

  v_issued_at := coalesce(v_ts.reviewed_at, now());
  v_rate_bps := public.get_effective_commission_rate_bps(v_issued_at);
  v_due_days := public.get_setting_int('payout_due_days', 7);

  v_gross := round((v_shift.rate_minor::numeric * v_ts.approved_minutes::numeric) / 60.0)::integer;
  v_commission_amt := round((v_gross::numeric * v_rate_bps::numeric) / 10000.0)::integer;
  v_due_at := v_issued_at + interval '10 days';

  insert into public.payouts (
    worker_id, assignment_id, organization_id, payout_account_id,
    gross_amount_minor, commission_rate_bps, commission_amount_minor,
    worker_transfer_amount_minor, organization_total_due_minor,
    currency, approved_minutes, rate_minor, status, due_at
  )
  values (
    v_assignment.worker_id, v_assignment.id, v_shift.organization_id, v_account.id,
    v_gross, v_rate_bps, v_commission_amt,
    v_gross, v_gross,
    v_shift.currency, v_ts.approved_minutes, v_shift.rate_minor,
    case
      when v_account.id is not null then 'payment_instruction_ready'::public.payout_status
      else 'approved'::public.payout_status
    end,
    now() + make_interval(days => v_due_days)
  )
  returning * into v_payout;

  insert into public.commission_obligations (
    organization_id, worker_id, assignment_id, payout_id,
    gross_amount_minor, commission_rate_bps, commission_amount_minor,
    currency, payer_type, status, due_at, invoice_reference
  )
  values (
    v_shift.organization_id, v_assignment.worker_id, v_assignment.id, v_payout.id,
    v_gross, v_rate_bps, v_commission_amt, v_shift.currency,
    'worker', 'invoiced', v_due_at, null
  )
  on conflict (assignment_id) do nothing;

  perform set_config('bridgehive.allow_invoice_transition', 'on', true);

  insert into public.worker_commission_invoices (
    invoice_number, worker_id, assignment_id, timesheet_id, organization_id,
    currency, approved_minutes, rate_minor,
    gross_amount_minor, commission_rate_bps, commission_amount_minor,
    status, issued_at, due_at
  )
  values (
    public.next_worker_invoice_number(),
    v_assignment.worker_id,
    v_assignment.id,
    v_ts.id,
    v_shift.organization_id,
    v_shift.currency,
    v_ts.approved_minutes,
    v_shift.rate_minor,
    v_gross,
    v_rate_bps,
    v_commission_amt,
    'open',
    v_issued_at,
    v_due_at
  )
  on conflict (timesheet_id) do nothing
  returning * into v_invoice;

  if v_invoice.id is null then
    select * into v_invoice
    from public.worker_commission_invoices
    where timesheet_id = v_ts.id;
  end if;

  update public.commission_obligations
  set invoice_reference = v_invoice.invoice_number
  where assignment_id = v_assignment.id
    and invoice_reference is null;

  perform set_config('bridgehive.allow_invoice_transition', 'off', true);

  select coalesce(display_name, legal_name) into v_org_name
  from public.organizations
  where id = v_shift.organization_id;

  perform public.create_audit_event(
    v_shift.organization_id,
    'worker_commission_invoice',
    v_invoice.id,
    'invoice_created',
    null,
    jsonb_build_object(
      'invoice_number', v_invoice.invoice_number,
      'gross_amount_minor', v_gross,
      'commission_amount_minor', v_commission_amt,
      'commission_rate_bps', v_rate_bps,
      'due_at', v_due_at,
      'payout_id', v_payout.id
    )
  );

  perform public.notify_worker_invoice(
    v_assignment.worker_id,
    'invoice_issued',
    'Bridge Hive commission invoice',
    format(
      'Your Bridge Hive commission invoice %s is due in 10 calendar days. The hospital pays your approved gross shift amount separately.',
      v_invoice.invoice_number
    ),
    v_invoice.id,
    v_invoice.invoice_number,
    24
  );

  return v_payout;
end;
$$;

drop trigger if exists worker_sandbox_commission_invoices_guard_invoice_number
  on public.worker_sandbox_commission_invoices;
drop function if exists public.worker_sandbox_invoices_guard_invoice_number();
drop function if exists public.next_sandbox_worker_invoice_number();
drop function if exists public.allocate_worker_invoice_number(text);
drop table if exists public.worker_invoice_numbering_config;
drop table if exists public.worker_invoice_number_series;
