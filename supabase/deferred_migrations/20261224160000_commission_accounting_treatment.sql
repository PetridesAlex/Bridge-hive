-- DEFERRED — commission accounting treatment and issue-time tax snapshots.
-- Do not apply to Bridge-Hive-Test or production without explicit approval.
-- Do not reapply 20261217120000_commission_auto_collect.sql.
-- Do not rewrite existing invoice, receipt, or document snapshot rows.
-- Empty VAT fields never select non-registration.
-- Live/production configuration remains unconfigured.

create table if not exists public.commission_accounting_config (
  singleton boolean primary key default true check (singleton),
  status text not null default 'unconfigured'
    check (status in (
      'unconfigured',
      'non_registered_approved',
      'registration_pending',
      'registered_approved'
    )),
  vat_number text,
  vat_rate_bps integer,
  vat_effective_date date,
  updated_at timestamptz not null default now(),
  constraint commission_accounting_config_non_registered_empty_vat
    check (
      status <> 'non_registered_approved'
      or (vat_number is null and vat_rate_bps is null and vat_effective_date is null)
    ),
  constraint commission_accounting_config_registered_requires_approval
    check (
      status <> 'registered_approved'
      or (
        nullif(trim(vat_number), '') is not null
        and vat_rate_bps is not null
        and vat_rate_bps > 0
        and vat_rate_bps <= 10000
        and vat_effective_date is not null
      )
    )
);

insert into public.commission_accounting_config (singleton, status)
values (true, 'unconfigured')
on conflict (singleton) do nothing;

alter table public.commission_accounting_config enable row level security;

revoke all on table public.commission_accounting_config from public, anon, authenticated;
grant select on table public.commission_accounting_config to service_role;

do $$
begin
  if to_regclass('public.worker_commission_document_snapshots') is null then
    return;
  end if;

  alter table public.worker_commission_document_snapshots
    add column if not exists tax_rate_bps integer,
    add column if not exists tax_effective_date date,
    add column if not exists commission_net_minor integer,
    add column if not exists commission_vat_minor integer;
end;
$$;

do $guard$
begin
  if to_regclass('public.worker_commission_document_snapshots') is null then
    return;
  end if;

  execute $fn$
create or replace function public.snapshot_worker_commission_invoice_document(p_invoice_id uuid)
returns public.worker_commission_document_snapshots
language plpgsql
security definer
set search_path = public
as $body$
declare
  v_invoice public.worker_commission_invoices;
  v_name text;
  v_email text;
  v_shift text;
  v_org text;
  v_row public.worker_commission_document_snapshots;
  v_status text := 'unconfigured';
  v_vat_number text := null;
  v_rate_bps integer := null;
  v_effective date := null;
  v_net integer;
  v_vat integer := 0;
  v_tax_lines jsonb := '[]'::jsonb;
begin
  if to_regclass('public.worker_commission_document_snapshots') is null then
    raise exception 'DOCUMENT_SNAPSHOTS_UNAVAILABLE';
  end if;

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

  if to_regclass('public.commission_accounting_config') is not null then
    select status, nullif(trim(vat_number), ''), vat_rate_bps, vat_effective_date
      into v_status, v_vat_number, v_rate_bps, v_effective
    from public.commission_accounting_config
    where singleton;
  end if;

  v_status := coalesce(v_status, 'unconfigured');
  v_net := v_invoice.commission_amount_minor;

  -- Empty VAT fields do not imply non-registration.
  if v_status = 'non_registered_approved' and v_vat_number is null then
    v_vat_number := null;
    v_rate_bps := null;
    v_effective := null;
    v_vat := 0;
    v_net := v_invoice.commission_amount_minor;
  elsif v_status = 'registered_approved'
        and v_vat_number is not null
        and v_rate_bps is not null
        and v_rate_bps > 0
        and v_effective is not null
        and (v_invoice.issued_at at time zone 'Europe/Nicosia')::date >= v_effective then
    v_vat := round(
      (v_invoice.commission_amount_minor * v_rate_bps)::numeric
      / (10000 + v_rate_bps)
    );
    v_net := v_invoice.commission_amount_minor - v_vat;
    v_tax_lines := jsonb_build_array(
      jsonb_build_object('label', 'Net commission', 'amountMinor', v_net),
      jsonb_build_object(
        'label',
        'VAT ' || case
          when v_rate_bps % 100 = 0 then (v_rate_bps / 100)::integer::text
          else trim(to_char(v_rate_bps / 100.0, 'FM999990.00'))
        end || '%',
        'amountMinor',
        v_vat
      )
    );
  else
    v_status := case
      when v_status = 'registration_pending' then 'registration_pending'
      else 'unconfigured'
    end;
    v_vat_number := null;
    v_rate_bps := null;
    v_effective := null;
    v_vat := 0;
    v_net := v_invoice.commission_amount_minor;
    v_tax_lines := '[]'::jsonb;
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
    issuer_vat_number, tax_configuration_status, tax_lines,
    tax_rate_bps, tax_effective_date, commission_net_minor, commission_vat_minor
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
    v_vat_number,
    v_status,
    v_tax_lines,
    v_rate_bps,
    v_effective,
    v_net,
    v_vat
  )
  returning * into v_row;

  return v_row;
end;
$body$;
  $fn$;

  execute 'revoke all on function public.snapshot_worker_commission_invoice_document(uuid) from public, anon, authenticated';
  execute 'grant execute on function public.snapshot_worker_commission_invoice_document(uuid) to service_role';
end
$guard$;
