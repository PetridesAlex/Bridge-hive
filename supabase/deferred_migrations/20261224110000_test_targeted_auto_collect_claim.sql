-- DEFERRED — Bridge-Hive-Test isolation for one-invoice auto-collect.
-- Do NOT apply to production.
-- Queue-wide claim_worker_invoice_auto_collect_jobs remains unchanged.
-- This function claims only the requested invoice job.

create or replace function public.claim_worker_invoice_auto_collect_job(
  p_invoice_id uuid
)
returns public.worker_invoice_auto_collect_jobs
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row public.worker_invoice_auto_collect_jobs;
begin
  if p_invoice_id is null then
    raise exception 'INVOICE_REQUIRED';
  end if;

  if not public.is_commission_auto_collect_enabled() then
    return null;
  end if;

  update public.worker_invoice_auto_collect_jobs j
  set
    status = 'processing',
    attempts = j.attempts + 1,
    updated_at = now()
  from public.worker_commission_invoices i
  where j.invoice_id = p_invoice_id
    and i.id = j.invoice_id
    and j.status = 'pending'
    and j.available_at <= now()
    and i.collection_policy = 'charge_on_issue'
    and i.status in ('open', 'past_due')
  returning j.* into v_row;

  return v_row;
end;
$$;

revoke all on function public.claim_worker_invoice_auto_collect_job(uuid) from public;
grant execute on function public.claim_worker_invoice_auto_collect_job(uuid) to service_role;

comment on function public.claim_worker_invoice_auto_collect_job(uuid) is
  'Claims only the pending auto-collect job for one invoice. Used for isolated Test collection.';
