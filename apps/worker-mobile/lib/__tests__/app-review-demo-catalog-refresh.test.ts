import { readFileSync } from 'node:fs';
import path from 'node:path';

import {
  APP_REVIEW_DEMO_INVOICE_ID,
  APP_REVIEW_DEMO_PAID_INVOICE_ID,
  APP_REVIEW_DEMO_SHIFT_ID,
  getPublishedAppReviewDemoCatalog,
  invoiceListFromDemoCatalog,
  publishAppReviewDemoCatalog,
  resetPublishedAppReviewDemoCatalogForTests,
  subscribeAppReviewDemoCatalog,
  type AppReviewDemoCatalog,
} from '../app-review-demo';

const root = path.join(__dirname, '../../../..');

function source(relativePath: string): string {
  return readFileSync(path.join(root, relativePath), 'utf8');
}

const unpaidCatalog: AppReviewDemoCatalog = {
  banner: {
    title: 'App Review demonstration account',
    body: 'Safe sample data',
  },
  shift: {
    id: APP_REVIEW_DEMO_SHIFT_ID,
    label: 'APP REVIEW DEMO — NOT A LIVE SHIFT',
    title: 'Day shift — Ward sample',
    organization_name: 'Demo Care Facility (sample)',
    location_name: 'Sample ward',
    required_role: 'registered_nurse',
    starts_at: '2030-01-15T08:00:00+00:00',
    ends_at: '2030-01-15T16:00:00+00:00',
    hourly_rate_minor: 1800,
    currency: 'EUR',
    status: 'published',
    actions_allowed: false,
  },
  timesheet: {
    id: '00000000-0000-4000-8000-000000000002',
    label: 'APP REVIEW DEMO — NOT A REAL TIMESHEET',
    status: 'approved',
    submitted_minutes: 450,
    approved_minutes: 450,
    actions_allowed: false,
  },
  invoice: {
    id: APP_REVIEW_DEMO_INVOICE_ID,
    label: 'APP REVIEW DEMO — NOT A REAL INVOICE',
    invoice_number: 'DEMO-INV-001',
    status: 'open',
    amount_minor: 3400,
    currency: 'EUR',
    due_at: '2030-01-22T00:00:00+00:00',
    actions_allowed: false,
    checkout_allowed: false,
  },
  paid_invoice: {
    id: APP_REVIEW_DEMO_PAID_INVOICE_ID,
    label: 'APP REVIEW DEMO — NOT A REAL INVOICE',
    invoice_number: 'DEMO-INV-002',
    status: 'paid',
    amount_minor: 2700,
    currency: 'EUR',
    due_at: '2020-01-22T00:00:00+00:00',
    paid_at: '2020-01-20T00:00:00+00:00',
    actions_allowed: false,
    checkout_allowed: false,
  },
};

function invoiceDueMinor(catalog: AppReviewDemoCatalog): number {
  return invoiceListFromDemoCatalog(catalog, 'worker-1')
    .filter((row) => row.status === 'open' || row.status === 'payment_processing' || row.status === 'past_due')
    .reduce((sum, row) => sum + row.commission_amount_minor, 0);
}

describe('app review demo catalog refresh', () => {
  afterEach(() => {
    resetPublishedAppReviewDemoCatalogForTests();
  });

  it('publishes the paid catalog so invoice lists and due totals agree immediately', () => {
    const seen: string[] = [];
    const unsubscribe = subscribeAppReviewDemoCatalog(() => {
      const published = getPublishedAppReviewDemoCatalog();
      if (published) seen.push(published.invoice.status);
    });

    expect(invoiceDueMinor(unpaidCatalog)).toBe(3400);

    const paidCatalog: AppReviewDemoCatalog = {
      ...unpaidCatalog,
      invoice: {
        ...unpaidCatalog.invoice,
        status: 'paid',
        paid_at: '2030-01-16T00:00:00+00:00',
      },
    };
    publishAppReviewDemoCatalog(paidCatalog);

    const rows = invoiceListFromDemoCatalog(paidCatalog, 'worker-1');
    expect(seen).toEqual(['paid']);
    expect(rows.find((row) => row.id === APP_REVIEW_DEMO_INVOICE_ID)?.status).toBe('paid');
    expect(rows.find((row) => row.id === APP_REVIEW_DEMO_PAID_INVOICE_ID)?.status).toBe('paid');
    expect(invoiceDueMinor(paidCatalog)).toBe(0);
    expect(
      rows
        .filter((row) => row.status === 'paid')
        .reduce((sum, row) => sum + row.commission_amount_minor, 0),
    ).toBe(6100);

    unsubscribe();
  });

  it('invalidates mounted invoice hooks after demonstration payment without changing settlement RPCs', () => {
    const demo = source('apps/worker-mobile/lib/app-review-demo.ts');
    const invoicesHook = source('apps/worker-mobile/hooks/useInvoices.ts');
    const invoiceHook = source('apps/worker-mobile/hooks/useInvoice.ts');
    const payments = source('apps/worker-mobile/app/(tabs)/payments.tsx');
    expect(demo).toContain("demoRpc<AppReviewDemoCatalog>('complete_app_review_demo_payment'");
    expect(demo).toContain('publishAppReviewDemoCatalog(result.data)');
    expect(invoicesHook).toContain('subscribeAppReviewDemoCatalog');
    expect(invoiceHook).toContain('subscribeAppReviewDemoCatalog');
    expect(payments).toContain('useInvoices(user?.id)');
    expect(payments).toContain("i.status === 'open' || i.status === 'payment_processing'");
    expect(demo).not.toContain('complete_worker_invoice_payment');
  });
});
