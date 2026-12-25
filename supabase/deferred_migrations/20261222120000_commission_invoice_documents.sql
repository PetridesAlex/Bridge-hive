-- DEFERRED — commission invoice documents, receipts and delivery outbox.
-- Do not apply to Bridge-Hive-Test or production without explicit approval.
-- Do not reapply 20261217120000_commission_auto_collect.sql.
-- This package does not change commission rate, due dates, collection gates,
-- consent, leases, PaymentIntent recovery, or settlement rules.
-- Trigger failures are swallowed so document work cannot roll back issuance
-- or a signed webhook settlement.

-- ---------------------------------------------------------------------------
-- Snapshots, receipts, deliveries
-- ---------------------------------------------------------------------------

create table if not exists public.worker_commission_document_snapshots (
  invoice_id uuid primary key references public.worker_commission_invoices (id) on delete restrict,
  invoice_number text not null,
  worker_id uuid not null,
  issued_at timestamptz not null,
  due_at timestamptz not null,
  currency text not null,
  approved_minutes integer not null,
  rate_minor integer not null,
  gross_amount_minor integer not null,
  commission_rate_bps integer not null,
  commission_amount_minor integer not null,
  timesheet_id uuid not null,
  assignment_id uuid not null,
  shift_title text,
  organization_name text,
  worker_billing_name text not null,
  billing_email text not null,
  issuer_legal_name text not null,
  issuer_address text not null,
  issuer_registration text not null,
  issuer_tin text not null,
  issuer_vat_number text,
  tax_configuration_status text not null default 'unconfigured',
  tax_lines jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  constraint worker_commission_document_snapshots_tax_lines_array
    check (jsonb_typeof(tax_lines) = 'array')
);

create table if not exists public.worker_commission_payment_receipts (
  id uuid primary key default gen_random_uuid(),
  receipt_number text not null unique,
  invoice_id uuid not null unique references public.worker_commission_invoices (id) on delete restrict,
  worker_id uuid not null,
  invoice_number text not null,
  amount_minor integer not null,
  currency text not null,
  paid_at timestamptz not null,
  payment_intent_id text,
  customer_payment_reference text not null,
  card_brand text,
  card_last4 text,
  stripe_receipt_url text,
  recipient_email_at_settlement text,
  created_at timestamptz not null default now()
);

create table if not exists public.worker_commission_document_deliveries (
  id uuid primary key default gen_random_uuid(),
  invoice_id uuid not null references public.worker_commission_invoices (id) on delete restrict,
  worker_id uuid not null,
  kind text not null check (kind in ('invoice_issued', 'payment_completed')),
  purpose text not null check (purpose in ('original', 'resend')),
  dedupe_key text not null unique,
  recipient_email text not null,
  locale text not null default 'en' check (locale in ('en', 'el')),
  status text not null default 'pending'
    check (status in ('pending', 'sending', 'sent', 'failed', 'ambiguous')),
  attempt_count integer not null default 0,
  provider_reference text,
  idempotency_key text not null,
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  sent_at timestamptz
);

create index if not exists worker_commission_document_deliveries_status_idx
  on public.worker_commission_document_deliveries (status, created_at);

create sequence if not exists public.worker_commission_receipt_number_seq;

alter table public.worker_commission_document_snapshots enable row level security;
alter table public.worker_commission_payment_receipts enable row level security;
alter table public.worker_commission_document_deliveries enable row level security;

revoke all on table public.worker_commission_document_snapshots from anon, authenticated;
revoke all on table public.worker_commission_payment_receipts from anon, authenticated;
revoke all on table public.worker_commission_document_deliveries from anon, authenticated;
grant select on table public.worker_commission_document_snapshots to authenticated;
grant select on table public.worker_commission_payment_receipts to authenticated;
grant select on table public.worker_commission_document_deliveries to authenticated;
grant all on table public.worker_commission_document_snapshots to service_role;
grant all on table public.worker_commission_payment_receipts to service_role;
grant all on table public.worker_commission_document_deliveries to service_role;

drop policy if exists worker_commission_document_snapshots_select on public.worker_commission_document_snapshots;
create policy worker_commission_document_snapshots_select
  on public.worker_commission_document_snapshots
  for select to authenticated
  using (
    worker_id = auth.uid()
    or public.is_platform_admin('platform_finance')
  );

drop policy if exists worker_commission_payment_receipts_select on public.worker_commission_payment_receipts;
create policy worker_commission_payment_receipts_select
  on public.worker_commission_payment_receipts
  for select to authenticated
  using (
    worker_id = auth.uid()
    or public.is_platform_admin('platform_finance')
  );

drop policy if exists worker_commission_document_deliveries_select on public.worker_commission_document_deliveries;
create policy worker_commission_document_deliveries_select
  on public.worker_commission_document_deliveries
  for select to authenticated
  using (
    worker_id = auth.uid()
    or public.is_platform_admin('platform_finance')
  );

-- ---------------------------------------------------------------------------
-- Snapshot + enqueue helpers
-- ---------------------------------------------------------------------------

create or replace function public.commission_document_verified_email(p_worker_id uuid)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select nullif(trim(u.email), '')
  from auth.users u
  where u.id = p_worker_id
    and u.email_confirmed_at is not null;
$$;

revoke all on function public.commission_document_verified_email(uuid) from public, anon, authenticated;
grant execute on function public.commission_document_verified_email(uuid) to service_role;

create or replace function public.snapshot_worker_commission_invoice_document(p_invoice_id uuid)
returns public.worker_commission_document_snapshots
language plpgsql
security definer
set search_path = public
as $$
declare
  v_invoice public.worker_commission_invoices;
  v_name text;
  v_email text;
  v_shift text;
  v_org text;
  v_row public.worker_commission_document_snapshots;
begin
  select * into v_invoice
  from public.worker_commission_invoices
  where id = p_invoice_id;

  if not found then
    raise exception 'INVOICE_NOT_FOUND';
  end if;

  select * into v_row
  from public.worker_commission_document_snapshots
  where invoice_id = p_invoice_id;
  if found then
    return v_row;
  end if;

  select nullif(trim(full_name), '') into v_name
  from public.profiles
  where id = v_invoice.worker_id;

  v_email := coalesce(public.commission_document_verified_email(v_invoice.worker_id), '');

  select s.title into v_shift
  from public.shift_assignments a
  join public.shifts s on s.id = a.shift_id
  where a.id = v_invoice.assignment_id;

  select coalesce(nullif(trim(display_name), ''), nullif(trim(legal_name), ''))
    into v_org
  from public.organizations
  where id = v_invoice.organization_id;

  insert into public.worker_commission_document_snapshots (
    invoice_id, invoice_number, worker_id, issued_at, due_at, currency,
    approved_minutes, rate_minor, gross_amount_minor, commission_rate_bps,
    commission_amount_minor, timesheet_id, assignment_id, shift_title,
    organization_name, worker_billing_name, billing_email,
    issuer_legal_name, issuer_address, issuer_registration, issuer_tin,
    issuer_vat_number, tax_configuration_status, tax_lines
  )
  values (
    v_invoice.id, v_invoice.invoice_number, v_invoice.worker_id, v_invoice.issued_at,
    v_invoice.due_at, v_invoice.currency, v_invoice.approved_minutes, v_invoice.rate_minor,
    v_invoice.gross_amount_minor, v_invoice.commission_rate_bps, v_invoice.commission_amount_minor,
    v_invoice.timesheet_id, v_invoice.assignment_id, v_shift, v_org,
    coalesce(v_name, 'Worker'), v_email,
    'BRIDGEHIVE MEDICAL RECRUITMENT LIMITED',
    'Αρχιεπισκόπου Μακαρίου Γ’ 237, DIANA HOUSE, 5ος όροφος, Διαμ./Γραφείο 518, 3105 Λεμεσός, Κύπρος',
    'HE 498387',
    '60418646N',
    null,
    'unconfigured',
    '[]'::jsonb
  )
  returning * into v_row;

  return v_row;
end;
$$;

create or replace function public.enqueue_worker_commission_document_delivery(
  p_invoice_id uuid,
  p_kind text,
  p_purpose text,
  p_recipient_email text,
  p_dedupe_key text
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_worker uuid;
  v_id uuid;
begin
  select worker_id into v_worker
  from public.worker_commission_invoices
  where id = p_invoice_id;
  if v_worker is null then
    raise exception 'INVOICE_NOT_FOUND';
  end if;

  insert into public.worker_commission_document_deliveries (
    invoice_id, worker_id, kind, purpose, dedupe_key, recipient_email, idempotency_key
  )
  values (
    p_invoice_id, v_worker, p_kind, p_purpose, p_dedupe_key,
    coalesce(nullif(trim(p_recipient_email), ''), 'missing-verified-email'),
    p_dedupe_key
  )
  on conflict (dedupe_key) do nothing
  returning id into v_id;

  if v_id is null then
    select id into v_id
    from public.worker_commission_document_deliveries
    where dedupe_key = p_dedupe_key;
  end if;

  return v_id;
end;
$$;

create or replace function public.record_worker_commission_payment_receipt(p_invoice_id uuid)
returns public.worker_commission_payment_receipts
language plpgsql
security definer
set search_path = public
as $$
declare
  v_invoice public.worker_commission_invoices;
  v_row public.worker_commission_payment_receipts;
  v_ref text;
begin
  select * into v_invoice
  from public.worker_commission_invoices
  where id = p_invoice_id
  for update;

  if not found then
    raise exception 'INVOICE_NOT_FOUND';
  end if;

  if v_invoice.status <> 'paid' or v_invoice.paid_at is null then
    raise exception 'RECEIPT_REQUIRES_SETTLED_INVOICE';
  end if;

  select * into v_row
  from public.worker_commission_payment_receipts
  where invoice_id = p_invoice_id;
  if found then
    return v_row;
  end if;

  v_ref := case
    when v_invoice.stripe_payment_intent_id is null then '—'
    else 'BH-' || right(v_invoice.stripe_payment_intent_id, 6)
  end;

  insert into public.worker_commission_payment_receipts (
    receipt_number, invoice_id, worker_id, invoice_number, amount_minor, currency,
    paid_at, payment_intent_id, customer_payment_reference, recipient_email_at_settlement
  )
  values (
    'WCR-' || to_char(v_invoice.paid_at at time zone 'UTC', 'YYYY') || '-' ||
      lpad(nextval('public.worker_commission_receipt_number_seq')::text, 6, '0'),
    v_invoice.id,
    v_invoice.worker_id,
    v_invoice.invoice_number,
    v_invoice.commission_amount_minor,
    v_invoice.currency,
    v_invoice.paid_at,
    v_invoice.stripe_payment_intent_id,
    v_ref,
    public.commission_document_verified_email(v_invoice.worker_id)
  )
  returning * into v_row;

  return v_row;
end;
$$;

create or replace function public.worker_commission_invoice_document_after_insert()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_snapshot public.worker_commission_document_snapshots;
begin
  begin
    v_snapshot := public.snapshot_worker_commission_invoice_document(new.id);
    perform public.enqueue_worker_commission_document_delivery(
      new.id,
      'invoice_issued',
      'original',
      v_snapshot.billing_email,
      new.id::text || ':invoice_issued:original'
    );
  exception when others then
    null;
  end;
  return new;
end;
$$;

create or replace function public.worker_commission_invoice_document_after_paid()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_receipt public.worker_commission_payment_receipts;
  v_email text;
begin
  if new.status = 'paid' and (old.status is distinct from 'paid') then
    begin
      perform public.snapshot_worker_commission_invoice_document(new.id);
      v_receipt := public.record_worker_commission_payment_receipt(new.id);
      v_email := coalesce(
        public.commission_document_verified_email(new.worker_id),
        v_receipt.recipient_email_at_settlement,
        ''
      );
      perform public.enqueue_worker_commission_document_delivery(
        new.id,
        'payment_completed',
        'original',
        v_email,
        new.id::text || ':payment_completed:original'
      );
    exception when others then
      null;
    end;
  end if;
  return new;
end;
$$;

drop trigger if exists worker_commission_invoice_document_insert on public.worker_commission_invoices;
create trigger worker_commission_invoice_document_insert
after insert on public.worker_commission_invoices
for each row execute function public.worker_commission_invoice_document_after_insert();

drop trigger if exists worker_commission_invoice_document_paid on public.worker_commission_invoices;
create trigger worker_commission_invoice_document_paid
after update of status on public.worker_commission_invoices
for each row execute function public.worker_commission_invoice_document_after_paid();

-- ---------------------------------------------------------------------------
-- Worker/admin read, resend, catch-up, claim
-- ---------------------------------------------------------------------------

create or replace function public.get_my_commission_invoice_documents(p_invoice_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_invoice public.worker_commission_invoices;
  v_snapshot public.worker_commission_document_snapshots;
  v_receipt public.worker_commission_payment_receipts;
  v_deliveries jsonb;
begin
  if auth.uid() is null then
    raise exception 'NOT_AUTHENTICATED';
  end if;

  select * into v_invoice
  from public.worker_commission_invoices
  where id = p_invoice_id;

  if not found then
    raise exception 'INVOICE_NOT_FOUND';
  end if;

  if v_invoice.worker_id <> auth.uid()
     and not public.is_platform_admin('platform_finance') then
    raise exception 'NOT_AUTHORIZED';
  end if;

  select * into v_snapshot
  from public.worker_commission_document_snapshots
  where invoice_id = p_invoice_id;

  select * into v_receipt
  from public.worker_commission_payment_receipts
  where invoice_id = p_invoice_id;

  select coalesce(jsonb_agg(jsonb_build_object(
    'kind', d.kind,
    'purpose', d.purpose,
    'status', d.status,
    'recipient_email', d.recipient_email,
    'attempt_count', d.attempt_count,
    'sent_at', d.sent_at
  ) order by d.created_at), '[]'::jsonb)
    into v_deliveries
  from public.worker_commission_document_deliveries d
  where d.invoice_id = p_invoice_id;

  return jsonb_build_object(
    'invoice_id', v_invoice.id,
    'invoice_status', v_invoice.status,
    'billing_email', v_snapshot.billing_email,
    'receipt_number', v_receipt.receipt_number,
    'receipt_available', v_invoice.status = 'paid' and v_receipt.id is not null,
    'deliveries', v_deliveries
  );
end;
$$;

create or replace function public.resend_worker_commission_document(
  p_invoice_id uuid,
  p_kind text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_invoice public.worker_commission_invoices;
  v_email text;
  v_id uuid;
  v_key text;
begin
  if auth.uid() is null then
    raise exception 'NOT_AUTHENTICATED';
  end if;
  if not public.is_platform_admin('platform_finance') then
    raise exception 'NOT_AUTHORIZED';
  end if;
  if p_kind not in ('invoice_issued', 'payment_completed') then
    raise exception 'INVALID_DOCUMENT_KIND';
  end if;

  select * into v_invoice
  from public.worker_commission_invoices
  where id = p_invoice_id;
  if not found then
    raise exception 'INVOICE_NOT_FOUND';
  end if;
  if p_kind = 'payment_completed' and v_invoice.status <> 'paid' then
    raise exception 'RECEIPT_REQUIRES_SETTLED_INVOICE';
  end if;

  v_email := public.commission_document_verified_email(v_invoice.worker_id);
  if v_email is null then
    raise exception 'VERIFIED_EMAIL_REQUIRED';
  end if;

  v_key := p_invoice_id::text || ':' || p_kind || ':resend:' || gen_random_uuid()::text;
  v_id := public.enqueue_worker_commission_document_delivery(
    p_invoice_id, p_kind, 'resend', v_email, v_key
  );

  perform public.create_audit_event(
    null,
    'worker_commission_document',
    p_invoice_id,
    'document_resend_requested',
    null,
    jsonb_build_object(
      'kind', p_kind,
      'delivery_id', v_id,
      'recipient_recorded', true
    )
  );

  return jsonb_build_object(
    'delivery_id', v_id,
    'invoice_id', p_invoice_id,
    'kind', p_kind,
    'purpose', 'resend'
  );
end;
$$;

create or replace function public.catch_up_worker_commission_documents(p_invoice_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_invoice public.worker_commission_invoices;
  v_snapshot public.worker_commission_document_snapshots;
begin
  select * into v_invoice
  from public.worker_commission_invoices
  where id = p_invoice_id;
  if not found then
    raise exception 'INVOICE_NOT_FOUND';
  end if;

  v_snapshot := public.snapshot_worker_commission_invoice_document(p_invoice_id);
  perform public.enqueue_worker_commission_document_delivery(
    p_invoice_id,
    'invoice_issued',
    'original',
    v_snapshot.billing_email,
    p_invoice_id::text || ':invoice_issued:original'
  );

  if v_invoice.status = 'paid' then
    perform public.record_worker_commission_payment_receipt(p_invoice_id);
    perform public.enqueue_worker_commission_document_delivery(
      p_invoice_id,
      'payment_completed',
      'original',
      coalesce(public.commission_document_verified_email(v_invoice.worker_id), ''),
      p_invoice_id::text || ':payment_completed:original'
    );
  end if;

  return jsonb_build_object('invoice_id', p_invoice_id, 'caught_up', true);
end;
$$;

create or replace function public.claim_worker_commission_document_deliveries(p_limit integer default 10)
returns setof public.worker_commission_document_deliveries
language plpgsql
security definer
set search_path = public
as $$
begin
  return query
  with picked as (
    select id
    from public.worker_commission_document_deliveries
    where status in ('pending', 'failed')
      and recipient_email <> 'missing-verified-email'
      and attempt_count < 8
    order by created_at
    limit greatest(1, least(coalesce(p_limit, 10), 25))
    for update skip locked
  )
  update public.worker_commission_document_deliveries d
  set status = 'sending',
      attempt_count = d.attempt_count + 1,
      updated_at = now()
  from picked
  where d.id = picked.id
  returning d.*;
end;
$$;

revoke all on function public.snapshot_worker_commission_invoice_document(uuid) from public, anon, authenticated;
revoke all on function public.enqueue_worker_commission_document_delivery(uuid, text, text, text, text) from public, anon, authenticated;
revoke all on function public.record_worker_commission_payment_receipt(uuid) from public, anon, authenticated;
revoke all on function public.catch_up_worker_commission_documents(uuid) from public, anon, authenticated;
revoke all on function public.claim_worker_commission_document_deliveries(integer) from public, anon, authenticated;
grant execute on function public.snapshot_worker_commission_invoice_document(uuid) to service_role;
grant execute on function public.enqueue_worker_commission_document_delivery(uuid, text, text, text, text) to service_role;
grant execute on function public.record_worker_commission_payment_receipt(uuid) to service_role;
grant execute on function public.catch_up_worker_commission_documents(uuid) to service_role;
grant execute on function public.claim_worker_commission_document_deliveries(integer) to service_role;

revoke all on function public.get_my_commission_invoice_documents(uuid) from public, anon;
grant execute on function public.get_my_commission_invoice_documents(uuid) to authenticated, service_role;
revoke all on function public.resend_worker_commission_document(uuid, text) from public, anon;
grant execute on function public.resend_worker_commission_document(uuid, text) to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'worker-commission-documents',
  'worker-commission-documents',
  false,
  5242880,
  array['application/pdf']
)
on conflict (id) do update
set public = false,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

comment on table public.worker_commission_document_snapshots is
  'Issue-time commission invoice document snapshot. Later profile edits do not rewrite it.';
comment on table public.worker_commission_payment_receipts is
  'One receipt per settled commission invoice. Refunds do not delete the original receipt.';
comment on function public.catch_up_worker_commission_documents(uuid) is
  'Idempotent repair of a missing snapshot, receipt or original delivery. Does not create an invoice, charge, or send email by itself.';
