import { readFileSync } from 'node:fs';
import path from 'node:path';

import {
  claimedJobMatchesInvoice,
  resolveAutoCollectScope,
} from '@/lib/billing/targeted-auto-collect';

const repoRoot = path.join(__dirname, '../../../../');
const TEST_URL = 'https://egtpiprwqgmkogthkmew.supabase.co';
const PROD_URL = 'https://hfnymqjrbppculcofaag.supabase.co';
const INVOICE_ID = '11111111-1111-4111-8111-111111111111';
const OTHER_ID = '22222222-2222-4222-8222-222222222222';

describe('targeted commission auto-collect isolation', () => {
  it('requires a targeted invoice on Bridge-Hive-Test so the pending queue cannot flush', () => {
    expect(
      resolveAutoCollectScope({
        supabaseUrl: TEST_URL,
        invoiceId: null,
      }),
    ).toEqual({ ok: false, status: 400, error: 'targeted_invoice_required' });
  });

  it('claims only the requested Test invoice', () => {
    expect(
      resolveAutoCollectScope({
        supabaseUrl: TEST_URL,
        invoiceId: INVOICE_ID,
      }),
    ).toEqual({ ok: true, mode: 'targeted', invoiceId: INVOICE_ID });
  });

  it('keeps queue mode available only when the target is not Bridge-Hive-Test', () => {
    expect(
      resolveAutoCollectScope({
        supabaseUrl: PROD_URL,
        invoiceId: null,
      }),
    ).toEqual({ ok: true, mode: 'queue' });
  });

  it('rejects a claimed job whose invoice does not match the requested invoice', () => {
    expect(claimedJobMatchesInvoice(OTHER_ID, INVOICE_ID)).toBe(false);
    expect(claimedJobMatchesInvoice(INVOICE_ID, INVOICE_ID)).toBe(true);
  });

  it('keeps the Test claim function invoice-scoped and deferred from production migrations', () => {
    const sql = readFileSync(
      path.join(
        repoRoot,
        'supabase/deferred_migrations/20261224110000_test_targeted_auto_collect_claim.sql',
      ),
      'utf8',
    );
    expect(sql).toContain('claim_worker_invoice_auto_collect_job');
    expect(sql).toContain('j.invoice_id = p_invoice_id');
    expect(sql).toContain('Do NOT apply to production');
    expect(sql).toContain(
      'create or replace function public.claim_worker_invoice_auto_collect_job(',
    );

    const runner = readFileSync(
      path.join(
        repoRoot,
        'apps/web/app/api/internal/worker-commission-auto-collect/route.ts',
      ),
      'utf8',
    );
    expect(runner).toContain('resolveAutoCollectScope');
    expect(runner).toContain('claim_worker_invoice_auto_collect_job');
    const helper = readFileSync(
      path.join(repoRoot, 'apps/web/lib/billing/targeted-auto-collect.ts'),
      'utf8',
    );
    expect(helper).toContain('targeted_invoice_required');
  });
});
