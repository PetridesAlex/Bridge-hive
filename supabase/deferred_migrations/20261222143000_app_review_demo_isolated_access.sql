-- Isolated App Review demonstration access.
-- Do not apply without explicit approval.
-- Keeps is_app_review_demo workers off live shifts, conversations, invoices,
-- Stripe, and financial tables. Demonstration state lives only in these tables.

create table if not exists public.app_review_demo_sessions (
  worker_id uuid primary key references public.worker_profiles (user_id) on delete cascade,
  upcoming_shift_claimed boolean not null default false,
  hours_submitted_minutes integer,
  hours_status text not null default 'ready'
    check (hours_status in ('ready', 'submitted')),
  unpaid_invoice_status text not null default 'open'
    check (unpaid_invoice_status in ('open', 'paid')),
  demo_payment_method_saved boolean not null default false,
  conversation_read_at timestamptz,
  updated_at timestamptz not null default now()
);

create table if not exists public.app_review_demo_messages (
  id uuid primary key default gen_random_uuid(),
  worker_id uuid not null references public.worker_profiles (user_id) on delete cascade,
  sender_kind text not null check (sender_kind in ('worker', 'organization_staff')),
  body text not null,
  created_at timestamptz not null default now()
);

create index if not exists app_review_demo_messages_worker_created_idx
  on public.app_review_demo_messages (worker_id, created_at);

alter table public.app_review_demo_sessions enable row level security;
alter table public.app_review_demo_messages enable row level security;

revoke all on table public.app_review_demo_sessions from public, anon, authenticated;
revoke all on table public.app_review_demo_messages from public, anon, authenticated;
grant all on table public.app_review_demo_sessions to service_role;
grant all on table public.app_review_demo_messages to service_role;

create or replace function public.app_review_demo_require_worker()
returns uuid
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED';
  end if;
  if not public.is_app_review_demo_worker(v_uid) then
    raise exception 'NOT_AUTHORIZED';
  end if;
  return v_uid;
end;
$$;

revoke all on function public.app_review_demo_require_worker() from public, anon, authenticated;

create or replace function public.app_review_demo_ensure_session(p_worker_id uuid)
returns public.app_review_demo_sessions
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row public.app_review_demo_sessions;
begin
  insert into public.app_review_demo_sessions (worker_id)
  values (p_worker_id)
  on conflict (worker_id) do nothing;

  if not exists (
    select 1 from public.app_review_demo_messages where worker_id = p_worker_id
  ) then
    insert into public.app_review_demo_messages (worker_id, sender_kind, body, created_at)
    values
      (
        p_worker_id,
        'organization_staff',
        'APP REVIEW DEMO — NOT A REAL CONVERSATION. Welcome to the demonstration inbox. You can reply here. This message never reaches a live organisation.',
        now() - interval '2 hours'
      ),
      (
        p_worker_id,
        'organization_staff',
        'APP REVIEW DEMO — Sample only. After you review the sample shift and invoices, you can send a demonstration reply in this thread.',
        now() - interval '1 hour'
      );
  end if;

  select * into v_row
  from public.app_review_demo_sessions
  where worker_id = p_worker_id;

  return v_row;
end;
$$;

revoke all on function public.app_review_demo_ensure_session(uuid) from public, anon, authenticated;

-- Serialize demonstration instants as ISO-8601 with an explicit UTC offset.
-- Postgres timestamptz::text uses a space and a short offset such as +00, which
-- Android Hermes rejects. These helpers keep the same instant.
create or replace function public.app_review_demo_iso8601(p_value timestamptz)
returns text
language sql
immutable
strict
set search_path = public
as $$
  select to_char(p_value at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.US') || '+00:00';
$$;

create or replace function public.app_review_demo_iso8601_utc_naive(p_value timestamp)
returns text
language sql
immutable
strict
set search_path = public
as $$
  -- Naive values from timezone('utc', ...) are UTC wall-clock times.
  select public.app_review_demo_iso8601(p_value at time zone 'utc');
$$;

revoke all on function public.app_review_demo_iso8601(timestamptz) from public, anon, authenticated;
revoke all on function public.app_review_demo_iso8601_utc_naive(timestamp) from public, anon, authenticated;

create or replace function public.get_app_review_demo_catalog()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid;
  v_state public.app_review_demo_sessions;
  v_unread integer := 0;
  v_last_preview text;
  v_last_at timestamptz;
  v_last_sender text;
  v_upcoming_start timestamptz := timezone('utc', now()) + interval '3 days';
  v_ended_start timestamptz := timezone('utc', now()) - interval '10 hours';
  v_ended_end timestamptz := timezone('utc', now()) - interval '2 hours';
begin
  v_uid := public.app_review_demo_require_worker();
  v_state := public.app_review_demo_ensure_session(v_uid);

  select count(*) into v_unread
  from public.app_review_demo_messages m
  where m.worker_id = v_uid
    and m.sender_kind = 'organization_staff'
    and (v_state.conversation_read_at is null or m.created_at > v_state.conversation_read_at);

  select m.body, m.created_at, m.sender_kind
    into v_last_preview, v_last_at, v_last_sender
  from public.app_review_demo_messages m
  where m.worker_id = v_uid
  order by m.created_at desc
  limit 1;

  return jsonb_build_object(
    'banner', jsonb_build_object(
      'title', 'App Review demonstration account',
      'body', 'Isolated sample data. Live shifts, real conversations, and live payments stay blocked.'
    ),
    'shift', jsonb_build_object(
      'id', '00000000-0000-4000-8000-000000000001',
      'label', 'APP REVIEW DEMO — NOT A LIVE SHIFT',
      'title', 'Day shift — Ward sample',
      'organization_name', 'Demo Care Facility (sample)',
      'location_name', 'Sample ward',
      'required_role', 'registered_nurse',
      'starts_at', public.app_review_demo_iso8601(v_upcoming_start),
      'ends_at', public.app_review_demo_iso8601(v_upcoming_start + interval '8 hours'),
      'hourly_rate_minor', 1800,
      'currency', 'EUR',
      'status', case when v_state.upcoming_shift_claimed then 'filled' else 'published' end,
      'actions_allowed', true,
      'claimed', v_state.upcoming_shift_claimed
    ),
    'ended_shift', jsonb_build_object(
      'id', '00000000-0000-4000-8000-000000000004',
      'label', 'APP REVIEW DEMO — NOT A LIVE SHIFT',
      'title', 'Completed sample shift — submit hours',
      'organization_name', 'Demo Care Facility (sample)',
      'location_name', 'Sample ward',
      'required_role', 'registered_nurse',
      'starts_at', public.app_review_demo_iso8601(v_ended_start),
      'ends_at', public.app_review_demo_iso8601(v_ended_end),
      'hourly_rate_minor', 1800,
      'currency', 'EUR',
      'status', 'published',
      'actions_allowed', true,
      'assignment_status', case when v_state.hours_status = 'submitted' then 'submitted' else 'accepted' end,
      'submitted_minutes', v_state.hours_submitted_minutes
    ),
    'timesheet', jsonb_build_object(
      'id', '00000000-0000-4000-8000-000000000002',
      'label', 'APP REVIEW DEMO — NOT A REAL TIMESHEET',
      'status', case when v_state.hours_status = 'submitted' then 'submitted' else 'approved' end,
      'submitted_minutes', coalesce(v_state.hours_submitted_minutes, 450),
      'approved_minutes', 450,
      'actions_allowed', true
    ),
    'invoice', jsonb_build_object(
      'id', '00000000-0000-4000-8000-000000000003',
      'label', 'APP REVIEW DEMO — NOT A REAL INVOICE',
      'invoice_number', 'DEMO-INV-001',
      'status', v_state.unpaid_invoice_status,
      'amount_minor', 3400,
      'currency', 'EUR',
      'due_at', public.app_review_demo_iso8601_utc_naive(timezone('utc', now()) + interval '7 days'),
      'paid_at', case
        when v_state.unpaid_invoice_status = 'paid' then public.app_review_demo_iso8601(now())
        else null
      end,
      'actions_allowed', true,
      'checkout_allowed', false,
      'demonstration_payment_allowed', v_state.unpaid_invoice_status = 'open'
    ),
    'paid_invoice', jsonb_build_object(
      'id', '00000000-0000-4000-8000-000000000005',
      'label', 'APP REVIEW DEMO — NOT A REAL INVOICE',
      'invoice_number', 'DEMO-INV-002',
      'status', 'paid',
      'amount_minor', 2700,
      'currency', 'EUR',
      'due_at', public.app_review_demo_iso8601_utc_naive(timezone('utc', now()) - interval '3 days'),
      'paid_at', public.app_review_demo_iso8601_utc_naive(timezone('utc', now()) - interval '2 days'),
      'actions_allowed', false,
      'checkout_allowed', false,
      'demonstration_payment_allowed', false
    ),
    'conversation', jsonb_build_object(
      'id', '00000000-0000-4000-8000-000000000006',
      'organization_id', '00000000-0000-4000-8000-0000000000d0',
      'organization_name', 'Demo Care Facility (sample)',
      'unread_count', v_unread,
      'last_message_at', public.app_review_demo_iso8601(v_last_at),
      'last_message_preview', v_last_preview,
      'last_sender_kind', v_last_sender
    ),
    'notifications', jsonb_build_array(
      jsonb_build_object(
        'id', '00000000-0000-4000-8000-000000000021',
        'type', 'shift_published',
        'title', 'APP REVIEW DEMO — Sample shift',
        'body', 'A demonstration shift is ready to review. This is not a live marketplace shift.',
        'data', jsonb_build_object('shift_id', '00000000-0000-4000-8000-000000000001'),
        'created_at', public.app_review_demo_iso8601(now())
      ),
      jsonb_build_object(
        'id', '00000000-0000-4000-8000-000000000022',
        'type', 'invoice_issued',
        'title', 'APP REVIEW DEMO — Sample invoice',
        'body', 'A demonstration unpaid invoice is ready to review. No real charge is possible.',
        'data', jsonb_build_object('invoice_id', '00000000-0000-4000-8000-000000000003'),
        'created_at', public.app_review_demo_iso8601(now())
      ),
      jsonb_build_object(
        'id', '00000000-0000-4000-8000-000000000023',
        'type', 'org_worker_message',
        'title', 'APP REVIEW DEMO — Sample message',
        'body', 'A demonstration conversation is available in Messages.',
        'data', jsonb_build_object('conversation_id', '00000000-0000-4000-8000-000000000006'),
        'created_at', public.app_review_demo_iso8601(now())
      )
    ),
    'payment_method', jsonb_build_object(
      'saved', v_state.demo_payment_method_saved,
      'label', 'DEMONSTRATION — NOT A REAL CARD',
      'brand', 'visa',
      'last4', '0000',
      'exp_month', 12,
      'exp_year', 2030,
      'real_authorization', false
    )
  );
end;
$$;

revoke all on function public.get_app_review_demo_catalog() from public;
revoke all on function public.get_app_review_demo_catalog() from anon;
grant execute on function public.get_app_review_demo_catalog() to authenticated;

create or replace function public.claim_app_review_demo_shift(p_shift_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid;
begin
  v_uid := public.app_review_demo_require_worker();
  perform public.app_review_demo_ensure_session(v_uid);

  if p_shift_id is distinct from '00000000-0000-4000-8000-000000000001'::uuid then
    raise exception 'APP_REVIEW_DEMO_FORBIDDEN';
  end if;

  update public.app_review_demo_sessions
  set upcoming_shift_claimed = true, updated_at = now()
  where worker_id = v_uid;

  return public.get_app_review_demo_catalog();
end;
$$;

create or replace function public.submit_app_review_demo_hours(
  p_shift_id uuid,
  p_submitted_minutes integer
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid;
begin
  v_uid := public.app_review_demo_require_worker();
  perform public.app_review_demo_ensure_session(v_uid);

  if p_shift_id is distinct from '00000000-0000-4000-8000-000000000004'::uuid then
    raise exception 'APP_REVIEW_DEMO_FORBIDDEN';
  end if;
  if p_submitted_minutes is null or p_submitted_minutes < 1 or p_submitted_minutes > 1440 then
    raise exception 'INVALID_HOURS';
  end if;

  update public.app_review_demo_sessions
  set hours_status = 'submitted',
      hours_submitted_minutes = p_submitted_minutes,
      updated_at = now()
  where worker_id = v_uid;

  return public.get_app_review_demo_catalog();
end;
$$;

create or replace function public.complete_app_review_demo_payment(p_invoice_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid;
begin
  v_uid := public.app_review_demo_require_worker();
  perform public.app_review_demo_ensure_session(v_uid);

  if p_invoice_id is distinct from '00000000-0000-4000-8000-000000000003'::uuid then
    raise exception 'APP_REVIEW_DEMO_FORBIDDEN';
  end if;

  update public.app_review_demo_sessions
  set unpaid_invoice_status = 'paid', updated_at = now()
  where worker_id = v_uid;

  return public.get_app_review_demo_catalog();
end;
$$;

create or replace function public.save_app_review_demo_payment_method()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid;
begin
  v_uid := public.app_review_demo_require_worker();
  perform public.app_review_demo_ensure_session(v_uid);

  update public.app_review_demo_sessions
  set demo_payment_method_saved = true, updated_at = now()
  where worker_id = v_uid;

  return public.get_app_review_demo_catalog();
end;
$$;

create or replace function public.list_app_review_demo_messages()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid;
begin
  v_uid := public.app_review_demo_require_worker();
  perform public.app_review_demo_ensure_session(v_uid);

  return coalesce(
    (
      select jsonb_agg(
        jsonb_build_object(
          'id', m.id,
          'conversation_id', '00000000-0000-4000-8000-000000000006',
          'sender_user_id', case
            when m.sender_kind = 'worker' then v_uid
            else '00000000-0000-4000-8000-0000000000d0'
          end,
          'sender_kind', m.sender_kind,
          'body', m.body,
          'created_at', m.created_at,
          'sender_name', case
            when m.sender_kind = 'worker' then 'You'
            else 'Demo Care Facility (sample)'
          end
        )
        order by m.created_at
      )
      from public.app_review_demo_messages m
      where m.worker_id = v_uid
    ),
    '[]'::jsonb
  );
end;
$$;

create or replace function public.send_app_review_demo_message(p_body text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid;
  v_body text := trim(coalesce(p_body, ''));
  v_id uuid;
begin
  v_uid := public.app_review_demo_require_worker();
  perform public.app_review_demo_ensure_session(v_uid);

  if char_length(v_body) = 0 then
    raise exception 'MESSAGE_BODY_REQUIRED';
  end if;
  if char_length(v_body) > 2000 then
    raise exception 'MESSAGE_BODY_TOO_LONG';
  end if;

  insert into public.app_review_demo_messages (worker_id, sender_kind, body)
  values (v_uid, 'worker', v_body)
  returning id into v_id;

  return jsonb_build_object('id', v_id);
end;
$$;

create or replace function public.mark_app_review_demo_conversation_read()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid;
begin
  v_uid := public.app_review_demo_require_worker();
  perform public.app_review_demo_ensure_session(v_uid);

  update public.app_review_demo_sessions
  set conversation_read_at = now(), updated_at = now()
  where worker_id = v_uid;
end;
$$;

revoke all on function public.claim_app_review_demo_shift(uuid) from public, anon;
revoke all on function public.submit_app_review_demo_hours(uuid, integer) from public, anon;
revoke all on function public.complete_app_review_demo_payment(uuid) from public, anon;
revoke all on function public.save_app_review_demo_payment_method() from public, anon;
revoke all on function public.list_app_review_demo_messages() from public, anon;
revoke all on function public.send_app_review_demo_message(text) from public, anon;
revoke all on function public.mark_app_review_demo_conversation_read() from public, anon;

grant execute on function public.claim_app_review_demo_shift(uuid) to authenticated;
grant execute on function public.submit_app_review_demo_hours(uuid, integer) to authenticated;
grant execute on function public.complete_app_review_demo_payment(uuid) to authenticated;
grant execute on function public.save_app_review_demo_payment_method() to authenticated;
grant execute on function public.list_app_review_demo_messages() to authenticated;
grant execute on function public.send_app_review_demo_message(text) to authenticated;
grant execute on function public.mark_app_review_demo_conversation_read() to authenticated;
