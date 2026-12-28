import { readFileSync } from 'node:fs';
import path from 'node:path';

import {
  APPROVED_TEST_DOCUMENT_MAILBOX,
  applyRecipientOverride,
  commissionAccountingConfigFromRow,
  parseDispatchInvoiceId,
  productionDocumentDispatchAccountingPreflight,
  resolveDocumentDispatchScope,
} from '@/lib/documents/targeted-dispatch';

const APPROVED_NON_REGISTERED = {
  status: 'non_registered_approved' as const,
  vatNumber: null,
  vatRateBps: null,
  vatEffectiveDate: null,
};

const repoRoot = path.join(__dirname, '../../../../');
const TEST_URL = 'https://egtpiprwqgmkogthkmew.supabase.co';
const PROD_URL = 'https://hfnymqjrbppculcofaag.supabase.co';
const INVOICE_ID = '11111111-1111-4111-8111-111111111111';
const OTHER_ID = '22222222-2222-4222-8222-222222222222';

describe('targeted commission document dispatch', () => {
  it('requires a targeted invoice on Bridge-Hive-Test so the pending queue cannot flush', () => {
    expect(
      resolveDocumentDispatchScope({
        supabaseUrl: TEST_URL,
        invoiceId: null,
      }),
    ).toEqual({ ok: false, status: 400, error: 'targeted_invoice_required' });
  });

  it('allows a Test invoice-scoped dispatch without changing the stored recipient', () => {
    expect(
      resolveDocumentDispatchScope({
        supabaseUrl: TEST_URL,
        invoiceId: INVOICE_ID,
      }),
    ).toEqual({
      ok: true,
      mode: 'targeted',
      invoiceId: INVOICE_ID,
      recipientOverride: null,
    });
  });

  it('applies the approved Test mailbox only to the selected invoice', () => {
    expect(
      resolveDocumentDispatchScope({
        supabaseUrl: TEST_URL,
        invoiceId: INVOICE_ID,
        overrideTo: APPROVED_TEST_DOCUMENT_MAILBOX,
        targetInvoiceId: INVOICE_ID,
      }),
    ).toEqual({
      ok: true,
      mode: 'targeted',
      invoiceId: INVOICE_ID,
      recipientOverride: APPROVED_TEST_DOCUMENT_MAILBOX,
    });
    expect(
      applyRecipientOverride(
        'cin.e2e.worker@bridgehive.test',
        APPROVED_TEST_DOCUMENT_MAILBOX,
      ),
    ).toBe(APPROVED_TEST_DOCUMENT_MAILBOX);
  });

  it('refuses a recipient override for another invoice or mailbox', () => {
    expect(
      resolveDocumentDispatchScope({
        supabaseUrl: TEST_URL,
        invoiceId: INVOICE_ID,
        overrideTo: APPROVED_TEST_DOCUMENT_MAILBOX,
        targetInvoiceId: OTHER_ID,
      }),
    ).toEqual({
      ok: false,
      status: 403,
      error: 'recipient_override_invoice_mismatch',
    });
    expect(
      resolveDocumentDispatchScope({
        supabaseUrl: TEST_URL,
        invoiceId: INVOICE_ID,
        overrideTo: 'other@example.com',
        targetInvoiceId: INVOICE_ID,
      }),
    ).toEqual({
      ok: false,
      status: 403,
      error: 'recipient_override_not_approved',
    });
  });

  it('lets approved production non-registration pass the accounting preflight', () => {
    expect(
      productionDocumentDispatchAccountingPreflight({
        databaseConfig: APPROVED_NON_REGISTERED,
      }),
    ).toEqual({ ok: true });
    expect(
      resolveDocumentDispatchScope({
        supabaseUrl: PROD_URL,
        invoiceId: INVOICE_ID,
        accountingConfig: APPROVED_NON_REGISTERED,
      }),
    ).toEqual({
      ok: true,
      mode: 'targeted',
      invoiceId: INVOICE_ID,
      recipientOverride: null,
    });
  });

  it('keeps unconfigured, pending, empty-VAT-only and incomplete registered treatment blocked', () => {
    expect(
      resolveDocumentDispatchScope({
        supabaseUrl: PROD_URL,
        invoiceId: INVOICE_ID,
      }),
    ).toEqual({
      ok: false,
      status: 403,
      error: 'production_issuance_blocked_pending_accounting_configuration',
    });
    expect(
      resolveDocumentDispatchScope({
        supabaseUrl: PROD_URL,
        invoiceId: INVOICE_ID,
        accountingConfig: {
          status: 'unconfigured',
          vatNumber: null,
          vatRateBps: null,
          vatEffectiveDate: null,
        },
      }),
    ).toEqual({
      ok: false,
      status: 403,
      error: 'production_issuance_blocked_pending_accounting_configuration',
    });
    expect(
      resolveDocumentDispatchScope({
        supabaseUrl: PROD_URL,
        invoiceId: INVOICE_ID,
        accountingConfig: {
          status: 'registration_pending',
          vatNumber: null,
          vatRateBps: null,
          vatEffectiveDate: null,
        },
      }),
    ).toEqual({
      ok: false,
      status: 403,
      error: 'production_issuance_blocked_pending_accounting_configuration',
    });
    expect(
      commissionAccountingConfigFromRow({
        status: 'unconfigured',
        vat_number: null,
        vat_rate_bps: null,
        vat_effective_date: null,
      }),
    ).toEqual({
      status: 'unconfigured',
      vatNumber: null,
      vatRateBps: null,
      vatEffectiveDate: null,
    });
    expect(
      resolveDocumentDispatchScope({
        supabaseUrl: PROD_URL,
        invoiceId: INVOICE_ID,
        accountingConfig: {
          status: 'registered_approved',
          vatNumber: null,
          vatRateBps: null,
          vatEffectiveDate: null,
        },
      }),
    ).toEqual({
      ok: false,
      status: 403,
      error: 'production_issuance_blocked_pending_accounting_configuration',
    });
  });

  it('rejects malformed invoice ids and keeps the claim route targeted on Test', () => {
    expect(parseDispatchInvoiceId('not-a-uuid')).toBeNull();
    expect(parseDispatchInvoiceId(INVOICE_ID)).toBe(INVOICE_ID);
    const route = readFileSync(
      path.join(repoRoot, 'apps/web/app/api/internal/worker-invoice-documents/route.ts'),
      'utf8',
    );
    expect(route).toContain('resolveDocumentDispatchScope');
    expect(route).toContain('commission_accounting_config');
    expect(route).toContain("eq('invoice_id', invoiceId)");
    expect(route).toContain("scope.mode === 'targeted'");
    expect(route).toContain('claimTargetedDeliveries');
    expect(route).toContain('documentEmailDispatchRefusalReason');
  });
});
