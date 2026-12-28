-- Rollback for 20261222160000_app_review_demo_catalog_iso_timestamps.sql
-- Do not apply without explicit approval.
-- Restores public.get_app_review_demo_catalog() to the previously applied
-- Postgres ::text timestamp serialization, then drops the ISO helpers.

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
      'starts_at', v_upcoming_start::text,
      'ends_at', (v_upcoming_start + interval '8 hours')::text,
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
      'starts_at', v_ended_start::text,
      'ends_at', v_ended_end::text,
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
      'due_at', (timezone('utc', now()) + interval '7 days')::text,
      'paid_at', case when v_state.unpaid_invoice_status = 'paid' then now()::text else null end,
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
      'due_at', (timezone('utc', now()) - interval '3 days')::text,
      'paid_at', (timezone('utc', now()) - interval '2 days')::text,
      'actions_allowed', false,
      'checkout_allowed', false,
      'demonstration_payment_allowed', false
    ),
    'conversation', jsonb_build_object(
      'id', '00000000-0000-4000-8000-000000000006',
      'organization_id', '00000000-0000-4000-8000-0000000000d0',
      'organization_name', 'Demo Care Facility (sample)',
      'unread_count', v_unread,
      'last_message_at', v_last_at,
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
        'created_at', now()
      ),
      jsonb_build_object(
        'id', '00000000-0000-4000-8000-000000000022',
        'type', 'invoice_issued',
        'title', 'APP REVIEW DEMO — Sample invoice',
        'body', 'A demonstration unpaid invoice is ready to review. No real charge is possible.',
        'data', jsonb_build_object('invoice_id', '00000000-0000-4000-8000-000000000003'),
        'created_at', now()
      ),
      jsonb_build_object(
        'id', '00000000-0000-4000-8000-000000000023',
        'type', 'org_worker_message',
        'title', 'APP REVIEW DEMO — Sample message',
        'body', 'A demonstration conversation is available in Messages.',
        'data', jsonb_build_object('conversation_id', '00000000-0000-4000-8000-000000000006'),
        'created_at', now()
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

drop function if exists public.app_review_demo_iso8601_utc_naive(timestamp);
drop function if exists public.app_review_demo_iso8601(timestamptz);
