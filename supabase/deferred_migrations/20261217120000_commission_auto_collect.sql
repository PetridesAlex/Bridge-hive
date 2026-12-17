-- DEFERRED — commission auto-collection + saved-card authorization.
-- Do NOT apply to production until terms, testing, and Live activation are approved.
-- Auto-collection stays disabled (platform_settings.commission_auto_collect_enabled = false).
-- Existing unpaid invoices are never auto-charged retroactively.
--
-- Includes live PaymentIntent recording (from deferred 042) so manual recovery
-- and automatic attempts share a durable stripe_payment_intent_id link.

-- ---------------------------------------------------------------------------
-- 1. Platform feature flag (default off)
-- ---------------------------------------------------------------------------
-- platform_settings already exists (011_financial_layer): key, value_json, updated_at.
-- Do not recreate it — CREATE TABLE IF NOT EXISTS would no-op on a wrong schema.

grant select on table public.platform_settings to authenticated;
grant all on table public.platform_settings to service_role;

insert into public.platform_settings (key, value_json)
values (
  'commission_auto_collect_enabled',
  jsonb_build_object('enabled', false, 'policy', 'charge_on_issue')
)
on conflict (key) do nothing;

create or replace function public.is_commission_auto_collect_enabled()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (select (value_json ->> 'enabled')::boolean
     from public.platform_settings
     where key = 'commission_auto_collect_enabled'),
    false
  );
$$;

revoke all on function public.is_commission_auto_collect_enabled() from public;
grant execute on function public.is_commission_auto_collect_enabled() to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 2. Explicit authorization (never inferred from OAuth / privacy / card alone)
-- ---------------------------------------------------------------------------

create table if not exists public.worker_commission_payment_authorizations (
  worker_id uuid primary key references public.profiles (id) on delete cascade,
  consent_version text not null,
  scope text not null,
  authorized_at timestamptz not null default now(),
  revoked_at timestamptz,
  stripe_customer_id text,
  default_payment_method_id text,
  card_brand text,
  card_last4 text,
  card_exp_month smallint,
  card_exp_year smallint,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint worker_commission_auth_scope_chk
    check (scope = 'bridge_hive_commission_invoices')
);

create index if not exists worker_commission_auth_active_idx
  on public.worker_commission_payment_authorizations (worker_id)
  where revoked_at is null and default_payment_method_id is not null;

alter table public.worker_commission_payment_authorizations enable row level security;

revoke all on table public.worker_commission_payment_authorizations from anon;
grant select on table public.worker_commission_payment_authorizations to authenticated;
grant all on table public.worker_commission_payment_authorizations to service_role;

drop policy if exists "worker_commission_auth_select_own" on public.worker_commission_payment_authorizations;
create policy "worker_commission_auth_select_own"
on public.worker_commission_payment_authorizations
for select
to authenticated
using (worker_id = auth.uid());

create or replace function public.worker_has_commission_payment_authorization(p_worker_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.worker_commission_payment_authorizations a
    where a.worker_id = p_worker_id
      and a.revoked_at is null
      and a.default_payment_method_id is not null
      and nullif(trim(a.default_payment_method_id), '') is not null
  );
$$;

revoke all on function public.worker_has_commission_payment_authorization(uuid) from public;
grant execute on function public.worker_has_commission_payment_authorization(uuid) to authenticated, service_role;

create or replace function public.record_worker_commission_payment_authorization(
  p_consent_version text,
  p_scope text,
  p_stripe_customer_id text,
  p_payment_method_id text,
  p_card_brand text default null,
  p_card_last4 text default null,
  p_card_exp_month smallint default null,
  p_card_exp_year smallint default null
)
returns public.worker_commission_payment_authorizations
language plpgsql
security definer
set search_path = public
as $$
declare
  v_worker_id uuid := auth.uid();
  v_row public.worker_commission_payment_authorizations;
begin
  if v_worker_id is null then
    raise exception 'NOT_AUTHENTICATED';
  end if;

  if coalesce(
    (select is_app_review_demo from public.worker_profiles where user_id = v_worker_id),
    false
  ) then
    raise exception 'APP_REVIEW_DEMO_FORBIDDEN';
  end if;

  if nullif(trim(p_consent_version), '') is null then
    raise exception 'CONSENT_VERSION_REQUIRED';
  end if;

  if p_scope is distinct from 'bridge_hive_commission_invoices' then
    raise exception 'CONSENT_SCOPE_INVALID';
  end if;

  if nullif(trim(p_payment_method_id), '') is null then
    raise exception 'PAYMENT_METHOD_REQUIRED';
  end if;

  insert into public.worker_commission_payment_authorizations as a (
    worker_id,
    consent_version,
    scope,
    authorized_at,
    revoked_at,
    stripe_customer_id,
    default_payment_method_id,
    card_brand,
    card_last4,
    card_exp_month,
    card_exp_year,
    updated_at
  )
  values (
    v_worker_id,
    trim(p_consent_version),
    p_scope,
    now(),
    null,
    nullif(trim(p_stripe_customer_id), ''),
    trim(p_payment_method_id),
    nullif(trim(p_card_brand), ''),
    nullif(trim(p_card_last4), ''),
    p_card_exp_month,
    p_card_exp_year,
    now()
  )
  on conflict (worker_id) do update
  set
    consent_version = excluded.consent_version,
    scope = excluded.scope,
    authorized_at = now(),
    revoked_at = null,
    stripe_customer_id = coalesce(excluded.stripe_customer_id, a.stripe_customer_id),
    default_payment_method_id = excluded.default_payment_method_id,
    card_brand = excluded.card_brand,
    card_last4 = excluded.card_last4,
    card_exp_month = excluded.card_exp_month,
    card_exp_year = excluded.card_exp_year,
    updated_at = now()
  returning * into v_row;

  perform public.create_audit_event(
    null,
    'worker_commission_payment_authorization',
    v_worker_id,
    'authorized',
    null,
    jsonb_build_object(
      'consent_version', v_row.consent_version,
      'scope', v_row.scope,
      'card_last4', v_row.card_last4
    )
  );

  return v_row;
end;
$$;

revoke all on function public.record_worker_commission_payment_authorization(
  text, text, text, text, text, text, smallint, smallint
) from public;
grant execute on function public.record_worker_commission_payment_authorization(
  text, text, text, text, text, text, smallint, smallint
) to authenticated;

create or replace function public.revoke_worker_commission_payment_authorization()
returns public.worker_commission_payment_authorizations
language plpgsql
security definer
set search_path = public
as $$
declare
  v_worker_id uuid := auth.uid();
  v_row public.worker_commission_payment_authorizations;
begin
  if v_worker_id is null then
    raise exception 'NOT_AUTHENTICATED';
  end if;

  update public.worker_commission_payment_authorizations
  set
    revoked_at = now(),
    default_payment_method_id = null,
    updated_at = now()
  where worker_id = v_worker_id
  returning * into v_row;

  if not found then
    raise exception 'AUTHORIZATION_NOT_FOUND';
  end if;

  perform public.create_audit_event(
    null,
    'worker_commission_payment_authorization',
    v_worker_id,
    'revoked',
    null,
    jsonb_build_object('consent_version', v_row.consent_version)
  );

  return v_row;
end;
$$;

revoke all on function public.revoke_worker_commission_payment_authorization() from public;
grant execute on function public.revoke_worker_commission_payment_authorization() to authenticated;

-- ---------------------------------------------------------------------------
-- 3. Invoice attempt coordination + failure classification columns
-- ---------------------------------------------------------------------------

alter table public.worker_commission_invoices
  add column if not exists collection_policy text
    check (collection_policy is null or collection_policy in ('manual', 'charge_on_issue')),
  add column if not exists last_payment_failure_class text
    check (
      last_payment_failure_class is null
      or last_payment_failure_class in (
        'hard_decline',
        'authentication_required',
        'processing',
        'canceled',
        'unknown'
      )
    ),
  add column if not exists last_payment_failure_at timestamptz,
  add column if not exists last_payment_failure_code text,
  add column if not exists payment_attempt_lease_until timestamptz,
  add column if not exists payment_attempt_mode text
    check (
      payment_attempt_mode is null
      or payment_attempt_mode in ('manual', 'automatic')
    );

comment on column public.worker_commission_invoices.collection_policy is
  'Per-invoice policy. Existing invoices stay null/manual; new invoices may use charge_on_issue only after activation.';

create table if not exists public.worker_invoice_payment_attempts (
  id uuid primary key default gen_random_uuid(),
  invoice_id uuid not null references public.worker_commission_invoices (id) on delete cascade,
  worker_id uuid not null references public.profiles (id) on delete cascade,
  mode text not null check (mode in ('manual', 'automatic')),
  stripe_mode text not null check (stripe_mode in ('live', 'test')),
  stripe_payment_intent_id text,
  status text not null default 'pending'
    check (status in ('pending', 'requires_action', 'processing', 'succeeded', 'failed', 'canceled')),
  failure_class text,
  lease_until timestamptz not null,
  idempotency_key text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (invoice_id, idempotency_key)
);

create index if not exists worker_invoice_payment_attempts_active_idx
  on public.worker_invoice_payment_attempts (invoice_id)
  where status in ('pending', 'requires_action', 'processing');

alter table public.worker_invoice_payment_attempts enable row level security;

revoke all on table public.worker_invoice_payment_attempts from anon;
grant select on table public.worker_invoice_payment_attempts to authenticated;
grant all on table public.worker_invoice_payment_attempts to service_role;

drop policy if exists "worker_invoice_payment_attempts_select_own" on public.worker_invoice_payment_attempts;
create policy "worker_invoice_payment_attempts_select_own"
on public.worker_invoice_payment_attempts
for select
to authenticated
using (worker_id = auth.uid());

create or replace function public.claim_worker_invoice_payment_attempt(
  p_invoice_id uuid,
  p_mode text,
  p_stripe_mode text,
  p_idempotency_key text,
  p_lease_seconds integer default 120
)
returns public.worker_invoice_payment_attempts
language plpgsql
security definer
set search_path = public
as $$
declare
  v_worker_id uuid := auth.uid();
  v_invoice public.worker_commission_invoices;
  v_active public.worker_invoice_payment_attempts;
  v_row public.worker_invoice_payment_attempts;
  v_lease timestamptz := now() + make_interval(secs => greatest(coalesce(p_lease_seconds, 120), 30));
begin
  if v_worker_id is null and auth.role() is distinct from 'service_role' then
    raise exception 'NOT_AUTHENTICATED';
  end if;

  if p_mode not in ('manual', 'automatic') then
    raise exception 'INVALID_ATTEMPT_MODE';
  end if;

  if p_stripe_mode not in ('live', 'test') then
    raise exception 'INVALID_STRIPE_MODE';
  end if;

  select * into v_invoice
  from public.worker_commission_invoices
  where id = p_invoice_id
  for update;

  if not found then
    raise exception 'INVOICE_NOT_FOUND';
  end if;

  if v_worker_id is not null and v_invoice.worker_id <> v_worker_id then
    raise exception 'NOT_AUTHORIZED';
  end if;

  if v_invoice.status not in ('open', 'past_due', 'payment_processing') then
    raise exception 'INVOICE_NOT_PAYABLE';
  end if;

  select * into v_active
  from public.worker_invoice_payment_attempts
  where invoice_id = p_invoice_id
    and status in ('pending', 'requires_action', 'processing')
    and lease_until > now()
  order by created_at desc
  limit 1
  for update;

  if found then
    if v_active.idempotency_key = p_idempotency_key then
      return v_active;
    end if;
    raise exception 'PAYMENT_ATTEMPT_IN_FLIGHT';
  end if;

  insert into public.worker_invoice_payment_attempts (
    invoice_id, worker_id, mode, stripe_mode, status, lease_until, idempotency_key
  )
  values (
    p_invoice_id,
    v_invoice.worker_id,
    p_mode,
    p_stripe_mode,
    'pending',
    v_lease,
    p_idempotency_key
  )
  on conflict (invoice_id, idempotency_key) do update
  set
    lease_until = excluded.lease_until,
    updated_at = now()
  returning * into v_row;

  update public.worker_commission_invoices
  set
    payment_attempt_lease_until = v_lease,
    payment_attempt_mode = p_mode,
    updated_at = now()
  where id = p_invoice_id;

  return v_row;
end;
$$;

revoke all on function public.claim_worker_invoice_payment_attempt(uuid, text, text, text, integer) from public;
grant execute on function public.claim_worker_invoice_payment_attempt(uuid, text, text, text, integer)
  to authenticated, service_role;

create or replace function public.complete_worker_invoice_payment_attempt(
  p_attempt_id uuid,
  p_status text,
  p_payment_intent_id text default null,
  p_failure_class text default null,
  p_failure_code text default null
)
returns public.worker_invoice_payment_attempts
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row public.worker_invoice_payment_attempts;
begin
  if p_status not in ('requires_action', 'processing', 'succeeded', 'failed', 'canceled') then
    raise exception 'INVALID_ATTEMPT_STATUS';
  end if;

  update public.worker_invoice_payment_attempts
  set
    status = p_status,
    stripe_payment_intent_id = coalesce(nullif(trim(p_payment_intent_id), ''), stripe_payment_intent_id),
    failure_class = p_failure_class,
    updated_at = now()
  where id = p_attempt_id
  returning * into v_row;

  if not found then
    raise exception 'ATTEMPT_NOT_FOUND';
  end if;

  if p_status in ('failed', 'canceled', 'requires_action') then
    update public.worker_commission_invoices
    set
      last_payment_failure_class = coalesce(p_failure_class, last_payment_failure_class),
      last_payment_failure_code = coalesce(nullif(trim(p_failure_code), ''), last_payment_failure_code),
      last_payment_failure_at = case
        when p_status = 'requires_action' then last_payment_failure_at
        else now()
      end,
      stripe_payment_intent_id = coalesce(v_row.stripe_payment_intent_id, stripe_payment_intent_id),
      payment_attempt_lease_until = case
        when p_status = 'requires_action' then payment_attempt_lease_until
        else null
      end,
      updated_at = now()
    where id = v_row.invoice_id;
  elsif p_status = 'processing' then
    update public.worker_commission_invoices
    set
      last_payment_failure_class = 'processing',
      stripe_payment_intent_id = coalesce(v_row.stripe_payment_intent_id, stripe_payment_intent_id),
      updated_at = now()
    where id = v_row.invoice_id;
  elsif p_status = 'succeeded' then
    update public.worker_commission_invoices
    set
      last_payment_failure_class = null,
      last_payment_failure_code = null,
      last_payment_failure_at = null,
      payment_attempt_lease_until = null,
      payment_attempt_mode = null,
      stripe_payment_intent_id = coalesce(v_row.stripe_payment_intent_id, stripe_payment_intent_id),
      updated_at = now()
    where id = v_row.invoice_id;
  end if;

  return v_row;
end;
$$;

revoke all on function public.complete_worker_invoice_payment_attempt(uuid, text, text, text, text) from public;
grant execute on function public.complete_worker_invoice_payment_attempt(uuid, text, text, text, text)
  to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 4. Live PaymentIntent recording (from deferred 042 — still unapplied)
-- ---------------------------------------------------------------------------

create or replace function public.record_worker_invoice_payment_intent(
  p_invoice_id uuid,
  p_stripe_customer_id text,
  p_payment_intent_id text
)
returns public.worker_commission_invoices
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row public.worker_commission_invoices;
begin
  if auth.uid() is null then
    raise exception 'NOT_AUTHENTICATED';
  end if;

  if coalesce(
    (select is_app_review_demo from public.worker_profiles where user_id = auth.uid()),
    false
  ) then
    raise exception 'APP_REVIEW_DEMO_FORBIDDEN';
  end if;

  select * into v_row
  from public.worker_commission_invoices
  where id = p_invoice_id
  for update;

  if not found then
    raise exception 'INVOICE_NOT_FOUND';
  end if;

  if v_row.worker_id <> auth.uid() then
    raise exception 'NOT_AUTHORIZED';
  end if;

  if v_row.status not in ('open', 'past_due', 'payment_processing') then
    raise exception 'INVOICE_NOT_PAYABLE';
  end if;

  if p_payment_intent_id is null or char_length(trim(p_payment_intent_id)) = 0 then
    raise exception 'PAYMENT_INTENT_REQUIRED';
  end if;

  perform set_config('bridgehive.allow_invoice_transition', 'on', true);

  update public.worker_commission_invoices
  set
    stripe_customer_id = coalesce(nullif(trim(p_stripe_customer_id), ''), stripe_customer_id),
    stripe_payment_intent_id = trim(p_payment_intent_id),
    status = case
      when status = 'past_due' then 'past_due'::public.worker_invoice_status
      else 'payment_processing'::public.worker_invoice_status
    end,
    updated_at = now()
  where id = v_row.id
  returning * into v_row;

  perform set_config('bridgehive.allow_invoice_transition', 'off', true);

  insert into public.worker_invoice_events (
    invoice_id, event_type, actor_user_id, provider_data
  )
  values (
    v_row.id,
    'payment_intent_initiated',
    auth.uid(),
    jsonb_build_object('payment_intent_id', v_row.stripe_payment_intent_id)
  );

  return v_row;
end;
$$;

revoke all on function public.record_worker_invoice_payment_intent(uuid, text, text) from public;
grant execute on function public.record_worker_invoice_payment_intent(uuid, text, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 5. Eligibility gate: require authorization before NEW shift claims
--    (existing assignments, invoices, Support remain accessible)
-- ---------------------------------------------------------------------------

-- Based on 039_app_review_demo_account.sql check_worker_eligibility, plus
-- payment_method_required after billing_restricted. Re-verify against HEAD
-- before applying if claim eligibility has changed again.
create or replace function public.check_worker_eligibility(
  p_worker_id uuid,
  p_shift_id uuid
)
returns text
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_shift public.shifts;
  v_worker public.worker_profiles;
  v_account_status public.account_status;
  v_req record;
  v_missing text;
  v_required text[];
begin
  select * into v_shift from public.shifts where id = p_shift_id;
  if not found then
    return 'shift_not_found';
  end if;

  select account_status into v_account_status
  from public.profiles
  where id = p_worker_id;

  if not found then
    return 'profile_missing';
  end if;

  if v_account_status <> 'active' then
    return 'account_not_active';
  end if;

  select * into v_worker from public.worker_profiles where user_id = p_worker_id;
  if not found then
    return 'worker_profile_missing';
  end if;

  if coalesce(v_worker.is_app_review_demo, false) then
    return 'app_review_demo';
  end if;

  if v_worker.verification_status <> 'verified' then
    return 'not_verified';
  end if;

  if not public.worker_has_satisfied_payout_account(p_worker_id) then
    return 'payout_account_required';
  end if;

  if public.worker_has_overdue_commission(p_worker_id) then
    return 'billing_restricted';
  end if;

  -- Saved-card + explicit commission auto-collect authorization required for NEW claims.
  if not public.worker_has_commission_payment_authorization(p_worker_id) then
    return 'payment_method_required';
  end if;

  if v_worker.worker_role is distinct from v_shift.required_role then
    return 'role_mismatch';
  end if;

  if v_worker.worker_role is not null then
    v_required := public.worker_required_credential_types(v_worker.worker_role);
    if coalesce(cardinality(v_required), 0) = 0 then
      return 'missing_credential:requirements';
    end if;

    select t.cred_type into v_missing
    from unnest(v_required) as t(cred_type)
    where not exists (
      select 1
      from public.credentials c
      where c.worker_id = p_worker_id
        and c.credential_type = t.cred_type
        and c.status = 'verified'
        and public.credential_expiry_is_valid(c.credential_type, c.expires_at)
    )
    limit 1;

    if v_missing is not null then
      return 'missing_credential:' || v_missing;
    end if;
  end if;

  for v_req in
    select requirement_type
    from public.shift_requirements
    where shift_id = p_shift_id
      and required = true
  loop
    if not exists (
      select 1
      from public.credentials c
      where c.worker_id = p_worker_id
        and c.credential_type = v_req.requirement_type
        and c.status = 'verified'
        and public.credential_expiry_is_valid(c.credential_type, c.expires_at)
    ) then
      return 'missing_credential:' || v_req.requirement_type;
    end if;
  end loop;

  if public.check_schedule_conflict(p_worker_id, v_shift.starts_at, v_shift.ends_at) then
    return 'schedule_conflict';
  end if;

  return 'eligible';
end;
$$;

revoke all on function public.check_worker_eligibility(uuid, uuid) from public;
grant execute on function public.check_worker_eligibility(uuid, uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 6. Auto-collect outbox (durable; processor must respect feature flag)
-- ---------------------------------------------------------------------------

create table if not exists public.worker_invoice_auto_collect_jobs (
  id uuid primary key default gen_random_uuid(),
  invoice_id uuid not null references public.worker_commission_invoices (id) on delete cascade,
  worker_id uuid not null references public.profiles (id) on delete cascade,
  status text not null default 'pending'
    check (status in ('pending', 'processing', 'succeeded', 'failed', 'skipped')),
  available_at timestamptz not null default now(),
  attempts integer not null default 0,
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (invoice_id)
);

alter table public.worker_invoice_auto_collect_jobs enable row level security;
revoke all on table public.worker_invoice_auto_collect_jobs from anon, authenticated;
grant all on table public.worker_invoice_auto_collect_jobs to service_role;

create or replace function public.enqueue_worker_invoice_auto_collect(p_invoice_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_invoice public.worker_commission_invoices;
  v_job_id uuid;
begin
  -- Never enqueue when feature is off — protects against accidental activation.
  if not public.is_commission_auto_collect_enabled() then
    return null;
  end if;

  select * into v_invoice
  from public.worker_commission_invoices
  where id = p_invoice_id;

  if not found then
    return null;
  end if;

  -- Only new charge_on_issue invoices; never retroactively charge older ones.
  if coalesce(v_invoice.collection_policy, 'manual') is distinct from 'charge_on_issue' then
    return null;
  end if;

  if v_invoice.status not in ('open', 'past_due') then
    return null;
  end if;

  insert into public.worker_invoice_auto_collect_jobs (invoice_id, worker_id)
  values (v_invoice.id, v_invoice.worker_id)
  on conflict (invoice_id) do nothing
  returning id into v_job_id;

  return v_job_id;
end;
$$;

revoke all on function public.enqueue_worker_invoice_auto_collect(uuid) from public;
grant execute on function public.enqueue_worker_invoice_auto_collect(uuid) to service_role;

comment on function public.enqueue_worker_invoice_auto_collect(uuid) is
  'Enqueues auto-collect only when platform flag is enabled and invoice.collection_policy = charge_on_issue. Default: no-op.';

-- ---------------------------------------------------------------------------
-- 7. New invoices: assign collection_policy (never rewrite existing / due_at)
-- ---------------------------------------------------------------------------

create or replace function public.worker_commission_invoices_assign_collection_policy()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  -- Existing rows are never updated by this trigger (BEFORE INSERT only).
  if new.collection_policy is null then
    if public.worker_has_commission_payment_authorization(new.worker_id) then
      new.collection_policy := 'charge_on_issue';
    else
      new.collection_policy := 'manual';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists worker_commission_invoices_assign_collection_policy
  on public.worker_commission_invoices;
create trigger worker_commission_invoices_assign_collection_policy
before insert on public.worker_commission_invoices
for each row
execute function public.worker_commission_invoices_assign_collection_policy();

create or replace function public.worker_commission_invoices_enqueue_auto_collect()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  -- enqueue_worker_invoice_auto_collect no-ops while the platform flag is off.
  perform public.enqueue_worker_invoice_auto_collect(new.id);
  return new;
end;
$$;

drop trigger if exists worker_commission_invoices_enqueue_auto_collect
  on public.worker_commission_invoices;
create trigger worker_commission_invoices_enqueue_auto_collect
after insert on public.worker_commission_invoices
for each row
execute function public.worker_commission_invoices_enqueue_auto_collect();

-- ---------------------------------------------------------------------------
-- 8. Durable job claim / complete for the application-owned runner
-- ---------------------------------------------------------------------------

create or replace function public.claim_worker_invoice_auto_collect_jobs(
  p_limit integer default 10
)
returns setof public.worker_invoice_auto_collect_jobs
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_commission_auto_collect_enabled() then
    return;
  end if;

  return query
  with picked as (
    select j.id
    from public.worker_invoice_auto_collect_jobs j
    join public.worker_commission_invoices i on i.id = j.invoice_id
    where j.status = 'pending'
      and j.available_at <= now()
      and i.collection_policy = 'charge_on_issue'
      and i.status in ('open', 'past_due')
    order by j.available_at asc
    limit greatest(coalesce(p_limit, 10), 1)
    for update of j skip locked
  )
  update public.worker_invoice_auto_collect_jobs j
  set
    status = 'processing',
    attempts = j.attempts + 1,
    updated_at = now()
  from picked
  where j.id = picked.id
  returning j.*;
end;
$$;

revoke all on function public.claim_worker_invoice_auto_collect_jobs(integer) from public;
grant execute on function public.claim_worker_invoice_auto_collect_jobs(integer) to service_role;

create or replace function public.complete_worker_invoice_auto_collect_job(
  p_job_id uuid,
  p_status text,
  p_last_error text default null,
  p_retry_seconds integer default null
)
returns public.worker_invoice_auto_collect_jobs
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row public.worker_invoice_auto_collect_jobs;
begin
  if p_status not in ('succeeded', 'failed', 'skipped', 'pending') then
    raise exception 'INVALID_JOB_STATUS';
  end if;

  update public.worker_invoice_auto_collect_jobs
  set
    status = p_status,
    last_error = left(coalesce(p_last_error, last_error), 500),
    available_at = case
      when p_status = 'pending' and p_retry_seconds is not null
        then now() + make_interval(secs => greatest(p_retry_seconds, 30))
      else available_at
    end,
    updated_at = now()
  where id = p_job_id
  returning * into v_row;

  if not found then
    raise exception 'JOB_NOT_FOUND';
  end if;

  return v_row;
end;
$$;

revoke all on function public.complete_worker_invoice_auto_collect_job(uuid, text, text, integer) from public;
grant execute on function public.complete_worker_invoice_auto_collect_job(uuid, text, text, integer) to service_role;

-- ---------------------------------------------------------------------------
-- 9. Failure classification + hardened apply (never reopen paid)
-- ---------------------------------------------------------------------------

create or replace function public.classify_worker_invoice_payment_failure(
  p_provider_data jsonb
)
returns text
language sql
immutable
set search_path = public
as $$
  select case
    when coalesce(p_provider_data->>'failure_class', '') in (
      'hard_decline', 'authentication_required', 'processing', 'canceled', 'unknown'
    ) then p_provider_data->>'failure_class'
    when lower(coalesce(p_provider_data->>'intent_status', '')) = 'processing'
      then 'processing'
    when lower(coalesce(p_provider_data->>'intent_status', '')) = 'canceled'
      then 'canceled'
    when lower(coalesce(p_provider_data->>'error_code', '')) = 'authentication_required'
      or lower(coalesce(p_provider_data->>'decline_code', '')) = 'authentication_required'
      or lower(coalesce(p_provider_data->>'intent_status', '')) = 'requires_action'
      then 'authentication_required'
    when lower(coalesce(p_provider_data->>'error_code', '')) in (
        'card_declined', 'expired_card', 'incorrect_cvc', 'incorrect_number', 'insufficient_funds'
      )
      or lower(coalesce(p_provider_data->>'decline_code', '')) in (
        'generic_decline', 'insufficient_funds', 'lost_card', 'stolen_card', 'do_not_honor'
      )
      or lower(coalesce(p_provider_data->>'intent_status', '')) = 'requires_payment_method'
      then 'hard_decline'
    else 'unknown'
  end;
$$;

revoke all on function public.classify_worker_invoice_payment_failure(jsonb) from public;
grant execute on function public.classify_worker_invoice_payment_failure(jsonb) to service_role;

create or replace function public.apply_worker_invoice_provider_event(
  p_provider_event_id text,
  p_event_type text,
  p_invoice_id uuid,
  p_amount_minor integer,
  p_currency text,
  p_payment_intent_id text default null,
  p_checkout_session_id text default null,
  p_provider_data jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row public.worker_commission_invoices;
  v_existing uuid;
  v_had_overdue boolean;
  v_still_overdue boolean;
  v_transitioned boolean;
  v_failure_class text;
  v_notify_type text;
  v_notify_title text;
  v_notify_body text;
  v_dedupe_hours integer;
begin
  if p_provider_event_id is null or char_length(trim(p_provider_event_id)) = 0 then
    raise exception 'PROVIDER_EVENT_REQUIRED';
  end if;

  select id into v_existing
  from public.worker_invoice_events
  where provider_event_id = trim(p_provider_event_id);

  if v_existing is not null then
    return jsonb_build_object('status', 'duplicate', 'event_id', v_existing);
  end if;

  if p_invoice_id is null then
    return jsonb_build_object('status', 'ignored', 'reason', 'unknown_invoice');
  end if;

  select * into v_row
  from public.worker_commission_invoices
  where id = p_invoice_id
  for update;

  if not found then
    return jsonb_build_object('status', 'ignored', 'reason', 'invoice_not_found');
  end if;

  if lower(trim(coalesce(p_event_type, ''))) in (
    'checkout.session.completed',
    'payment_intent.succeeded',
    'checkout_completed',
    'payment_succeeded'
  ) then
    if p_amount_minor is distinct from v_row.commission_amount_minor
       or upper(coalesce(p_currency, '')) is distinct from upper(v_row.currency) then
      insert into public.worker_invoice_events (
        invoice_id, event_type, provider_event_id, provider_data
      )
      values (
        v_row.id,
        'payment_amount_mismatch',
        trim(p_provider_event_id),
        jsonb_build_object(
          'expected_amount', v_row.commission_amount_minor,
          'expected_currency', v_row.currency,
          'received_amount', p_amount_minor,
          'received_currency', p_currency
        )
      );
      return jsonb_build_object('status', 'rejected', 'reason', 'amount_or_currency_mismatch');
    end if;

    -- Already settled: acknowledge without regressing.
    if v_row.status = 'paid' then
      insert into public.worker_invoice_events (
        invoice_id, event_type, provider_event_id, provider_data
      )
      values (
        v_row.id,
        'payment_confirmed_duplicate',
        trim(p_provider_event_id),
        coalesce(p_provider_data, '{}'::jsonb)
      );
      return jsonb_build_object('status', 'paid', 'invoice_id', v_row.id, 'reason', 'already_paid');
    end if;

    if v_row.status not in ('open', 'payment_processing', 'past_due') then
      insert into public.worker_invoice_events (
        invoice_id, event_type, provider_event_id, provider_data
      )
      values (
        v_row.id,
        'payment_not_transitioned',
        trim(p_provider_event_id),
        jsonb_build_object('reason', 'status_not_payable', 'status', v_row.status)
      );
      return jsonb_build_object('status', 'rejected', 'reason', 'not_transitioned');
    end if;

    v_had_overdue := public.worker_has_overdue_commission(v_row.worker_id);
    perform set_config('bridgehive.allow_invoice_transition', 'on', true);

    update public.worker_commission_invoices
    set
      status = 'paid',
      paid_at = coalesce(paid_at, now()),
      stripe_payment_intent_id = coalesce(p_payment_intent_id, stripe_payment_intent_id),
      stripe_checkout_session_id = coalesce(p_checkout_session_id, stripe_checkout_session_id),
      last_payment_failure_class = null,
      last_payment_failure_code = null,
      last_payment_failure_at = null,
      payment_attempt_lease_until = null,
      payment_attempt_mode = null,
      updated_at = now()
    where id = v_row.id
      and status in ('open', 'payment_processing', 'past_due')
    returning * into v_row;

    v_transitioned := found;
    perform set_config('bridgehive.allow_invoice_transition', 'off', true);

    if not v_transitioned then
      return jsonb_build_object('status', 'rejected', 'reason', 'not_transitioned');
    end if;

    update public.worker_invoice_payment_attempts
    set status = 'succeeded', updated_at = now()
    where invoice_id = v_row.id
      and status in ('pending', 'requires_action', 'processing');

    insert into public.worker_invoice_events (
      invoice_id, event_type, provider_event_id, provider_data
    )
    values (
      v_row.id,
      'payment_confirmed',
      trim(p_provider_event_id),
      coalesce(p_provider_data, '{}'::jsonb)
    );

    update public.commission_obligations
    set status = 'paid', paid_at = coalesce(paid_at, now())
    where assignment_id = v_row.assignment_id
      and status is distinct from 'paid';

    perform public.create_audit_event(
      v_row.organization_id,
      'worker_commission_invoice',
      v_row.id,
      'payment_confirmed',
      null,
      jsonb_build_object('invoice_number', v_row.invoice_number)
    );

    perform public.notify_worker_invoice(
      v_row.worker_id,
      'payment_confirmed',
      'Payment confirmed',
      format('Payment for invoice %s is confirmed.', v_row.invoice_number),
      v_row.id,
      v_row.invoice_number,
      24
    );

    v_still_overdue := public.worker_has_overdue_commission(v_row.worker_id);
    if v_had_overdue and not v_still_overdue then
      perform public.notify_worker_invoice(
        v_row.worker_id,
        'marketplace_restored',
        'Marketplace access restored',
        'All overdue commission invoices are paid. You can claim new shifts again if otherwise eligible.',
        v_row.id,
        v_row.invoice_number,
        24
      );
    end if;

    return jsonb_build_object('status', 'paid', 'invoice_id', v_row.id);
  end if;

  if lower(trim(coalesce(p_event_type, ''))) in (
    'payment_intent.payment_failed',
    'checkout.session.expired',
    'payment_failed',
    'checkout_expired'
  ) then
    v_failure_class := public.classify_worker_invoice_payment_failure(
      coalesce(p_provider_data, '{}'::jsonb)
    );

    insert into public.worker_invoice_events (
      invoice_id, event_type, provider_event_id, provider_data
    )
    values (
      v_row.id,
      case
        when lower(p_event_type) like '%expired%' then 'checkout_expired'
        else 'payment_failed'
      end,
      trim(p_provider_event_id),
      coalesce(p_provider_data, '{}'::jsonb)
        || jsonb_build_object('failure_class', v_failure_class)
    );

    -- Settled / void invoices never reopen from a later failure event.
    if v_row.status in ('paid', 'void', 'uncollectible') then
      return jsonb_build_object(
        'status', 'recorded',
        'reason', 'failure_ignored_settled',
        'invoice_status', v_row.status,
        'failure_class', v_failure_class
      );
    end if;

    update public.worker_commission_invoices
    set
      last_payment_failure_class = v_failure_class,
      last_payment_failure_code = coalesce(
        nullif(p_provider_data->>'error_code', ''),
        nullif(p_provider_data->>'decline_code', ''),
        last_payment_failure_code
      ),
      last_payment_failure_at = now(),
      stripe_payment_intent_id = coalesce(p_payment_intent_id, stripe_payment_intent_id),
      payment_attempt_lease_until = null,
      updated_at = now()
    where id = v_row.id;

    if v_row.status = 'payment_processing' then
      perform set_config('bridgehive.allow_invoice_transition', 'on', true);
      update public.worker_commission_invoices
      set
        status = case
          when due_at <= now() then 'past_due'::public.worker_invoice_status
          else 'open'::public.worker_invoice_status
        end,
        past_due_at = case
          when due_at <= now() then coalesce(past_due_at, now())
          else past_due_at
        end,
        -- due_at is never rewritten on failure.
        updated_at = now()
      where id = v_row.id;
      perform set_config('bridgehive.allow_invoice_transition', 'off', true);
    end if;

    update public.worker_invoice_payment_attempts
    set
      status = case
        when v_failure_class = 'authentication_required' then 'requires_action'
        else 'failed'
      end,
      failure_class = v_failure_class,
      updated_at = now()
    where invoice_id = v_row.id
      and status in ('pending', 'requires_action', 'processing');

    if v_failure_class = 'authentication_required' then
      v_notify_type := 'payment_failed_authentication';
      v_notify_title := 'Bank confirmation needed';
      v_notify_body := format(
        'Your bank needs you to confirm payment for invoice %s. Open the invoice and select Complete payment.',
        v_row.invoice_number
      );
      v_dedupe_hours := 6;
    elsif v_failure_class = 'hard_decline' then
      v_notify_type := 'payment_failed_decline';
      v_notify_title := 'Automatic payment was unsuccessful';
      v_notify_body := format(
        'Automatic payment for invoice %s was unsuccessful. Open this invoice to retry with your saved card or choose another card.',
        v_row.invoice_number
      );
      v_dedupe_hours := 6;
    else
      v_notify_type := 'payment_failed';
      v_notify_title := 'Payment not completed';
      v_notify_body := format(
        'Payment for invoice %s was not completed. You can try again.',
        v_row.invoice_number
      );
      v_dedupe_hours := 6;
    end if;

    perform public.notify_worker_invoice(
      v_row.worker_id,
      v_notify_type,
      v_notify_title,
      v_notify_body,
      v_row.id,
      v_row.invoice_number,
      v_dedupe_hours
    );

    return jsonb_build_object(
      'status', 'recorded',
      'reason', 'payment_failed_or_expired',
      'failure_class', v_failure_class
    );
  end if;

  if lower(trim(coalesce(p_event_type, ''))) in (
    'charge.refunded',
    'refund',
    'charge.refund.updated'
  ) then
    insert into public.worker_invoice_events (
      invoice_id, event_type, provider_event_id, provider_data
    )
    values (
      v_row.id,
      'refund_exception',
      trim(p_provider_event_id),
      coalesce(p_provider_data, '{}'::jsonb)
    );

    -- Refunds never flip paid → unpaid. Finance handles exceptions separately.
    perform public.create_audit_event(
      v_row.organization_id,
      'worker_commission_invoice',
      v_row.id,
      'refund_exception',
      null,
      jsonb_build_object(
        'invoice_number', v_row.invoice_number,
        'invoice_status', v_row.status
      )
    );

    return jsonb_build_object('status', 'recorded', 'reason', 'refund_exception');
  end if;

  insert into public.worker_invoice_events (
    invoice_id, event_type, provider_event_id, provider_data
  )
  values (
    v_row.id,
    coalesce(nullif(trim(p_event_type), ''), 'provider_event'),
    trim(p_provider_event_id),
    coalesce(p_provider_data, '{}'::jsonb)
  );

  return jsonb_build_object('status', 'recorded', 'reason', 'generic');
end;
$$;

revoke all on function public.apply_worker_invoice_provider_event(
  text, text, uuid, integer, text, text, text, jsonb
) from public;
grant execute on function public.apply_worker_invoice_provider_event(
  text, text, uuid, integer, text, text, text, jsonb
) to service_role;

comment on function public.apply_worker_invoice_provider_event(
  text, text, uuid, integer, text, text, text, jsonb
) is
  'Settles or records invoice provider events. Paid invoices never reopen. Failure events classify last_payment_failure_* and notify with dedupe.';
