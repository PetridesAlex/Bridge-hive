import { readFileSync } from 'node:fs';
import path from 'node:path';

const root = path.join(__dirname, '../../../..');

function source(relativePath: string): string {
  return readFileSync(path.join(root, relativePath), 'utf8');
}

describe('isolated app review access', () => {
  it('keeps live marketplace and payment RPCs blocked for demo workers', () => {
    const demoSql = source(
      'supabase/deferred_migrations/20261222143000_app_review_demo_isolated_access.sql',
    );
    const original = source('supabase/migrations/039_app_review_demo_account.sql');
    expect(original).toContain("return 'app_review_demo'");
    expect(original).toContain('APP_REVIEW_DEMO_FORBIDDEN');
    expect(demoSql).toContain('app_review_demo_require_worker');
    expect(demoSql).toContain('is_app_review_demo_worker');
    expect(demoSql).not.toContain('insert into public.shift_assignments');
    expect(demoSql).not.toContain('insert into public.worker_commission_invoices');
    expect(demoSql).not.toContain('insert into public.organization_worker_conversations');
    expect(demoSql).toContain('real_authorization');
    expect(demoSql).toContain('checkout_allowed');
  });

  it('uses demonstration payment and document paths instead of Stripe or live PDFs', () => {
    const invoice = source('apps/worker-mobile/app/(tabs)/invoices/[id].tsx');
    const payment = source('apps/worker-mobile/app/(tabs)/profile/payment-method.tsx');
    const pdfActions = source('apps/worker-mobile/lib/invoice-pdf-actions.ts');
    expect(invoice).toContain('completeAppReviewDemoPayment');
    expect(invoice).toContain('prepareInvoicePdfFile');
    expect(invoice).toContain('Complete demonstration payment');
    expect(pdfActions).toContain('writeAppReviewDemoPdf');
    expect(pdfActions).toContain('downloadMyCommissionDocument');
    expect(payment).toContain('saveAppReviewDemoPaymentMethod');
    expect(payment).toContain('NOT A REAL CARD');
    expect(payment).toContain('not a saved payment authorization');
    expect(payment).toContain('startWorkerPaymentSetupSheet');
  });
});
