import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import {
  COMMISSION_AUTO_CONSENT_SUMMARY_EN,
  WORKER_COMMISSION_AUTO_COLLECT_ENABLED_DEFAULT,
  WORKER_COMMISSION_AUTO_CONSENT_VERSION,
  buildPaymentFailedNotification,
  canStartAutomaticCollectionAttempt,
  canStartManualPaymentAttempt,
  classifyInvoicePaymentFailure,
  collectionPolicyForNewInvoice,
  failureClassFromProviderData,
  invoiceStatusAllowsFailureReopen,
  invoiceStatusAllowsPaidTransition,
  resolveInvoicePaymentRecovery,
} from '@bridge-hive/domain';
import { claimErrorMessage } from '@bridge-hive/domain';

const repoRoot = join(__dirname, '../../../../');

describe('commission auto-collect domain', () => {
  it('keeps auto-collect disabled by default and names the consent version', () => {
    expect(WORKER_COMMISSION_AUTO_COLLECT_ENABLED_DEFAULT).toBe(false);
    expect(WORKER_COMMISSION_AUTO_CONSENT_VERSION).toBe('commission-auto-v1');
    expect(COMMISSION_AUTO_CONSENT_SUMMARY_EN).toMatch(/17%/);
    expect(COMMISSION_AUTO_CONSENT_SUMMARY_EN).toMatch(/10 calendar days/);
  });

  it('classifies Stripe failures for recovery without inventing declines from timeouts', () => {
    expect(
      classifyInvoicePaymentFailure({
        intentStatus: 'requires_action',
        errorCode: 'authentication_required',
      }),
    ).toBe('authentication_required');
    expect(
      classifyInvoicePaymentFailure({
        intentStatus: 'requires_payment_method',
        errorCode: 'card_declined',
        declineCode: 'insufficient_funds',
      }),
    ).toBe('hard_decline');
    expect(
      classifyInvoicePaymentFailure({ intentStatus: 'processing' }),
    ).toBe('processing');
    expect(classifyInvoicePaymentFailure({})).toBe('unknown');
    expect(
      classifyInvoicePaymentFailure({ intentStatus: 'requires_payment_method' }),
    ).toBe('hard_decline');
  });

  it('maps recovery after insufficient funds then allows manual success path', () => {
    const afterDecline = resolveInvoicePaymentRecovery({
      invoiceStatus: 'open',
      failureClass: 'hard_decline',
      amountLabel: '€12.00',
    });
    expect(afterDecline).toMatchObject({
      action: 'retry',
      title: 'Automatic payment was unsuccessful',
      ctaLabel: 'Try payment again · €12.00',
    });

    // Manual PaymentSheet success settles via webhook; UI then shows paid.
    expect(
      resolveInvoicePaymentRecovery({
        invoiceStatus: 'paid',
        failureClass: 'hard_decline',
        amountLabel: '€12.00',
      }).action,
    ).toBe('paid');
  });

  it('maps authentication-required recovery to Complete payment', () => {
    expect(
      resolveInvoicePaymentRecovery({
        invoiceStatus: 'open',
        failureClass: 'authentication_required',
        amountLabel: '€12.00',
      }),
    ).toMatchObject({
      action: 'complete_authentication',
      ctaLabel: 'Complete payment',
    });
  });

  it('maps payment_method_required claim errors for workers', () => {
    expect(claimErrorMessage('NOT_ELIGIBLE:payment_method_required')).toMatch(
      /Save a card and authorize/,
    );
  });

  it('assigns charge_on_issue only when authorization is active; otherwise manual', () => {
    expect(
      collectionPolicyForNewInvoice({ hasActiveAuthorization: true }),
    ).toBe('charge_on_issue');
    expect(
      collectionPolicyForNewInvoice({ hasActiveAuthorization: false }),
    ).toBe('manual');
  });
});

describe('invoice-level payment coordination', () => {
  it('fails closed for automatic collection when lease RPC is missing', () => {
    expect(
      canStartAutomaticCollectionAttempt({
        requiresDurableLease: true,
        leaseRpcAvailable: false,
        hasActiveLease: false,
      }),
    ).toEqual({ ok: false, reason: 'lease_rpc_unavailable' });
  });

  it('blocks automatic and manual when another attempt holds the lease', () => {
    const shared = {
      requiresDurableLease: true,
      leaseRpcAvailable: true,
      hasActiveLease: true,
      leaseMode: 'automatic' as const,
    };
    expect(canStartAutomaticCollectionAttempt(shared)).toEqual({
      ok: false,
      reason: 'attempt_in_flight',
    });
    expect(canStartManualPaymentAttempt(shared)).toEqual({
      ok: false,
      reason: 'attempt_in_flight',
    });
  });

  it('allows manual without lease RPC but still reconciles processing intents', () => {
    expect(
      canStartManualPaymentAttempt({
        requiresDurableLease: false,
        leaseRpcAvailable: false,
        hasActiveLease: false,
      }),
    ).toEqual({ ok: true });

    expect(
      canStartManualPaymentAttempt({
        requiresDurableLease: false,
        leaseRpcAvailable: false,
        hasActiveLease: false,
        intentStatus: 'processing',
      }),
    ).toEqual({ ok: false, reason: 'intent_needs_reconciliation' });

    expect(
      canStartAutomaticCollectionAttempt({
        requiresDurableLease: true,
        leaseRpcAvailable: true,
        hasActiveLease: false,
        intentStatus: 'succeeded',
      }),
    ).toEqual({ ok: false, reason: 'intent_needs_reconciliation' });
  });

  it('treats repeated taps as in-flight or reconcile when intent is uncertain', () => {
    const inFlight = canStartManualPaymentAttempt({
      requiresDurableLease: true,
      leaseRpcAvailable: true,
      hasActiveLease: true,
      leaseMode: 'manual',
    });
    expect(inFlight.ok).toBe(false);
    if (!inFlight.ok) expect(inFlight.reason).toBe('attempt_in_flight');
    const reconcile = canStartManualPaymentAttempt({
      requiresDurableLease: true,
      leaseRpcAvailable: true,
      hasActiveLease: false,
      intentStatus: 'succeeded',
    });
    expect(reconcile.ok).toBe(false);
    if (!reconcile.ok) expect(reconcile.reason).toBe('intent_needs_reconciliation');
  });
});

describe('webhook failure classification and settled-invoice protection', () => {
  it('reads failure_class from provider_data and falls back to Stripe codes', () => {
    expect(
      failureClassFromProviderData({
        failure_class: 'hard_decline',
        error_code: 'card_declined',
        decline_code: 'insufficient_funds',
      }),
    ).toBe('hard_decline');
    expect(
      failureClassFromProviderData({
        intent_status: 'requires_action',
        error_code: 'authentication_required',
      }),
    ).toBe('authentication_required');
    expect(failureClassFromProviderData({})).toBe('unknown');
  });

  it('builds deduped failure notification payloads by class', () => {
    expect(
      buildPaymentFailedNotification({
        invoiceNumber: 'WH-1001',
        failureClass: 'hard_decline',
      }),
    ).toMatchObject({
      type: 'payment_failed_decline',
      dedupeHours: 6,
    });
    expect(
      buildPaymentFailedNotification({
        invoiceNumber: 'WH-1001',
        failureClass: 'authentication_required',
      }),
    ).toMatchObject({
      type: 'payment_failed_authentication',
      dedupeHours: 6,
    });
  });

  it('never reopens paid from later failure or refund-shaped status checks', () => {
    expect(invoiceStatusAllowsFailureReopen('paid')).toBe(false);
    expect(invoiceStatusAllowsFailureReopen('void')).toBe(false);
    expect(invoiceStatusAllowsFailureReopen('payment_processing')).toBe(true);
    expect(invoiceStatusAllowsPaidTransition('paid')).toBe(false);
    expect(invoiceStatusAllowsPaidTransition('open')).toBe(true);
    expect(invoiceStatusAllowsPaidTransition('past_due')).toBe(true);
  });

  it('keeps out-of-order duplicate success as already-paid and failure on paid ignored', () => {
    // Domain mirrors SQL apply_worker_invoice_provider_event rules.
    expect(invoiceStatusAllowsPaidTransition('paid')).toBe(false);
    expect(invoiceStatusAllowsFailureReopen('paid')).toBe(false);
  });
});

describe('revoked consent and new-invoice policy', () => {
  it('revoked consent yields manual policy for subsequent invoices only', () => {
    expect(
      collectionPolicyForNewInvoice({ hasActiveAuthorization: false }),
    ).toBe('manual');
    // Existing charge_on_issue rows are never rewritten by collectionPolicyForNewInvoice.
  });
});

describe('deferred migration and runner source gates', () => {
  const deferred = readFileSync(
    join(
      repoRoot,
      'supabase/deferred_migrations/20261217120000_commission_auto_collect.sql',
    ),
    'utf8',
  );

  it('keeps auto-collect deferred and never reopens paid invoices', () => {
    expect(
      existsSync(
        join(
          repoRoot,
          'supabase/migrations/20261217120000_commission_auto_collect.sql',
        ),
      ),
    ).toBe(false);
    expect(deferred).toContain('failure_ignored_settled');
    expect(deferred).toContain('Paid invoices never reopen');
    expect(deferred).toContain('claim_worker_invoice_payment_attempt');
    expect(deferred).toContain('claim_worker_invoice_auto_collect_jobs');
    expect(deferred).toContain('worker_commission_invoices_assign_collection_policy');
    expect(deferred).toMatch(/due_at is never rewritten on failure/);
  });

  it('fails closed in collect when lease RPC is missing', () => {
    const collect = readFileSync(
      join(
        repoRoot,
        'supabase/functions/collect-worker-invoice-commission/index.ts',
      ),
      'utf8',
    );
    expect(collect).toContain('lease_rpc_unavailable');
    expect(collect).toContain('Fail-closed without claim_worker_invoice_payment_attempt');
    expect(collect).not.toMatch(/if \(\/function \.\* does not exist[\s\S]*return;\s*\}/);
  });

  it('does not register auto-collect cron in vercel.json yet', () => {
    const vercel = readFileSync(
      join(repoRoot, 'apps/web/vercel.json'),
      'utf8',
    );
    expect(vercel).not.toContain('worker-commission-auto-collect');
    expect(
      existsSync(
        join(
          repoRoot,
          'apps/web/app/api/internal/worker-commission-auto-collect/route.ts',
        ),
      ),
    ).toBe(true);
  });

  it('prefers the collect dispatch secret over the service-role bearer', () => {
    const runner = readFileSync(
      join(
        repoRoot,
        'apps/web/app/api/internal/worker-commission-auto-collect/route.ts',
      ),
      'utf8',
    );
    expect(runner).toContain('WORKER_COMMISSION_COLLECT_SECRET');
    expect(runner).toContain('collectSecret.length >= 16');
    expect(runner).toContain('Authorization: `Bearer ${collectToken}`');
    expect(runner).not.toContain('Authorization: `Bearer ${serviceKey}`');
    expect(runner).toContain('claim_worker_invoice_auto_collect_job');
  });

  it('reuses only an unfinished commission SetupIntent', () => {
    const setup = readFileSync(
      join(
        repoRoot,
        'supabase/functions/create-worker-payment-setup-sheet/index.ts',
      ),
      'utf8',
    );
    expect(setup).toContain("intent.status === 'requires_payment_method'");
    expect(setup).toContain("intent.status === 'requires_confirmation'");
    expect(setup).toContain("intent.status === 'requires_action'");
    expect(setup).not.toContain('worker-setup-${user.id}');
  });
});
