import { timingSafeEqual } from 'node:crypto';

import { createClient } from '@supabase/supabase-js';
import { NextResponse } from 'next/server';

import {
  claimedJobMatchesInvoice,
  resolveAutoCollectScope,
} from '@/lib/billing/targeted-auto-collect';
import { parseDispatchInvoiceId } from '@/lib/documents/targeted-dispatch';
import { workerCommissionAutoCollectCronRefusalReason } from '@/lib/push/env';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Durable application-owned runner for charge_on_issue auto-collect jobs.
 * Not registered in vercel.json until Live activation is approved.
 * Requires WORKER_PUSH_DISPATCH_SECRET or CRON_SECRET.
 *
 * Safety stack (all must pass):
 * 1. Preview isolation (never on Vercel Preview)
 * 2. WORKER_COMMISSION_AUTO_COLLECT_CRON=1
 * 3. DB platform_settings.commission_auto_collect_enabled (claim RPC no-ops when off)
 * 4. invoice.collection_policy = charge_on_issue
 * 5. Durable payment-attempt lease inside collect-worker-invoice-commission
 */
function authorized(request: Request): boolean {
  const secrets = [
    process.env.WORKER_PUSH_DISPATCH_SECRET,
    process.env.CRON_SECRET,
  ].filter((value): value is string => typeof value === 'string' && value.length >= 16);

  if (secrets.length === 0) return false;

  const header = request.headers.get('authorization') ?? '';
  const actual = Buffer.from(header);

  for (const secret of secrets) {
    const expected = Buffer.from(`Bearer ${secret}`);
    if (actual.length === expected.length && timingSafeEqual(actual, expected)) {
      return true;
    }
  }
  return false;
}

function serviceClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    throw new Error('supabase_env');
  }
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

function collectFunctionUrl(): string | null {
  const base =
    process.env.NEXT_PUBLIC_SUPABASE_URL ?? process.env.SUPABASE_URL ?? '';
  if (!base) return null;
  return `${base.replace(/\/$/, '')}/functions/v1/collect-worker-invoice-commission`;
}

/** Collect accepts the service role or the dedicated dispatch secret. Prefer the secret: exact service-role match can fail across key formats. */
function collectAuthorizationToken(): string | null {
  const collectSecret = process.env.WORKER_COMMISSION_COLLECT_SECRET?.trim() ?? '';
  if (collectSecret.length >= 16) return collectSecret;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ?? '';
  return serviceKey.length > 0 ? serviceKey : null;
}

type CollectJob = {
  id: string;
  invoice_id: string;
  attempts: number;
};

type CollectResult = {
  ok?: boolean;
  skipped?: boolean;
  reason?: string;
  error?: string;
  status?: string;
  requiresAction?: boolean;
  failureClass?: string;
  reconciled?: boolean;
};

async function processJob(
  supabase: ReturnType<typeof serviceClient>,
  job: CollectJob,
  collectUrl: string,
  collectToken: string,
): Promise<{ jobId: string; outcome: string }> {
  let collectBody: CollectResult = {};
  let httpStatus = 0;

  try {
    const res = await fetch(collectUrl, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${collectToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ invoice_id: job.invoice_id }),
    });
    httpStatus = res.status;
    collectBody = (await res.json().catch(() => ({}))) as CollectResult;
  } catch (err) {
    const message = err instanceof Error ? err.message : 'collect_fetch_failed';
    await supabase.rpc('complete_worker_invoice_auto_collect_job', {
      p_job_id: job.id,
      p_status: 'pending',
      p_last_error: message.slice(0, 500),
      p_retry_seconds: Math.min(300 * Math.max(job.attempts, 1), 3600),
    });
    return { jobId: job.id, outcome: 'retry_fetch_error' };
  }

  if (collectBody.ok === true) {
    await supabase.rpc('complete_worker_invoice_auto_collect_job', {
      p_job_id: job.id,
      p_status: 'succeeded',
      p_last_error: collectBody.status ?? null,
    });
    return {
      jobId: job.id,
      outcome: collectBody.reconciled ? 'reconciled' : 'succeeded',
    };
  }

  if (collectBody.skipped) {
    const terminal =
      collectBody.reason === 'auto_collect_disabled' ||
      collectBody.reason === 'collection_policy_not_charge_on_issue' ||
      collectBody.reason === 'authorization_missing' ||
      collectBody.reason === 'invoice_not_collectible';
    await supabase.rpc('complete_worker_invoice_auto_collect_job', {
      p_job_id: job.id,
      p_status: terminal ? 'skipped' : 'pending',
      p_last_error: collectBody.reason ?? 'skipped',
      p_retry_seconds: terminal
        ? null
        : Math.min(120 * Math.max(job.attempts, 1), 1800),
    });
    return { jobId: job.id, outcome: `skipped:${collectBody.reason ?? 'unknown'}` };
  }

  if (collectBody.requiresAction || collectBody.failureClass === 'authentication_required') {
    await supabase.rpc('complete_worker_invoice_auto_collect_job', {
      p_job_id: job.id,
      p_status: 'failed',
      p_last_error: 'authentication_required',
    });
    return { jobId: job.id, outcome: 'requires_action' };
  }

  if (
    collectBody.error === 'lease_rpc_unavailable' ||
    collectBody.reason === 'attempt_in_flight' ||
    httpStatus === 409 ||
    httpStatus === 503
  ) {
    await supabase.rpc('complete_worker_invoice_auto_collect_job', {
      p_job_id: job.id,
      p_status: 'pending',
      p_last_error: collectBody.error ?? collectBody.reason ?? `http_${httpStatus}`,
      p_retry_seconds: Math.min(180 * Math.max(job.attempts, 1), 3600),
    });
    return { jobId: job.id, outcome: 'retry_coordination' };
  }

  if (collectBody.failureClass === 'hard_decline' || collectBody.ok === false) {
    await supabase.rpc('complete_worker_invoice_auto_collect_job', {
      p_job_id: job.id,
      p_status: 'failed',
      p_last_error: collectBody.failureClass ?? collectBody.error ?? 'failed',
    });
    return { jobId: job.id, outcome: `failed:${collectBody.failureClass ?? 'unknown'}` };
  }

  await supabase.rpc('complete_worker_invoice_auto_collect_job', {
    p_job_id: job.id,
    p_status: 'pending',
    p_last_error: collectBody.error ?? `http_${httpStatus}`,
    p_retry_seconds: Math.min(300 * Math.max(job.attempts, 1), 3600),
  });
  return { jobId: job.id, outcome: 'retry_unknown' };
}

async function handle(request: Request) {
  if (!authorized(request)) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }

  const refusal = workerCommissionAutoCollectCronRefusalReason();
  if (refusal) {
    return NextResponse.json({
      enabled: false,
      reason: refusal,
    });
  }

  const collectUrl = collectFunctionUrl();
  const collectToken = collectAuthorizationToken();
  if (!collectUrl || !collectToken) {
    return NextResponse.json({ error: 'unavailable' }, { status: 500 });
  }

  try {
    const url = new URL(request.url);
    const body = (await request.json().catch(() => ({}))) as {
      invoiceId?: unknown;
      invoice_id?: unknown;
    };
    const invoiceId =
      parseDispatchInvoiceId(body.invoiceId) ??
      parseDispatchInvoiceId(body.invoice_id) ??
      parseDispatchInvoiceId(url.searchParams.get('invoiceId')) ??
      parseDispatchInvoiceId(url.searchParams.get('invoice_id'));
    const scope = resolveAutoCollectScope({
      supabaseUrl:
        process.env.NEXT_PUBLIC_SUPABASE_URL ?? process.env.SUPABASE_URL ?? '',
      invoiceId,
    });
    if (!scope.ok) {
      return NextResponse.json(
        { enabled: false, reason: scope.error },
        { status: scope.status },
      );
    }

    const supabase = serviceClient();
    const claimedResult =
      scope.mode === 'targeted'
        ? await supabase.rpc('claim_worker_invoice_auto_collect_job', {
            p_invoice_id: scope.invoiceId,
          })
        : await supabase.rpc('claim_worker_invoice_auto_collect_jobs', {
            p_limit: 10,
          });

    if (claimedResult.error) {
      // Missing migration: refuse rather than invent a charge path.
      if (/function .* does not exist|Could not find/i.test(claimedResult.error.message)) {
        return NextResponse.json({
          enabled: false,
          reason: 'lease_or_job_rpc_unavailable',
        });
      }
      return NextResponse.json({ error: 'rpc_failed' }, { status: 500 });
    }

    const targetedRow = Array.isArray(claimedResult.data)
      ? claimedResult.data[0]
      : claimedResult.data;
    const claimed = (
      scope.mode === 'targeted'
        ? targetedRow
          ? [targetedRow]
          : []
        : (claimedResult.data ?? [])
    ) as CollectJob[];
    if (claimed.length === 0) {
      return NextResponse.json({
        enabled: true,
        claimed: 0,
        results: [],
        invoiceId: scope.mode === 'targeted' ? scope.invoiceId : null,
      });
    }

    const results = [];
    for (const job of claimed) {
      if (
        scope.mode === 'targeted' &&
        !claimedJobMatchesInvoice(job.invoice_id, scope.invoiceId)
      ) {
        return NextResponse.json(
          { error: 'claimed_invoice_mismatch' },
          { status: 500 },
        );
      }
      results.push(await processJob(supabase, job, collectUrl, collectToken));
    }

    return NextResponse.json({
      enabled: true,
      claimed: claimed.length,
      results,
      invoiceId: scope.mode === 'targeted' ? scope.invoiceId : null,
    });
  } catch {
    return NextResponse.json({ error: 'unavailable' }, { status: 500 });
  }
}

export async function GET(request: Request) {
  return handle(request);
}

export async function POST(request: Request) {
  return handle(request);
}
