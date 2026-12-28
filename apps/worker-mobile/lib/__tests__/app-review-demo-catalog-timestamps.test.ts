import { readFileSync } from 'node:fs';
import path from 'node:path';

import {
  APP_REVIEW_DEMO_ENDED_SHIFT_ID,
  APP_REVIEW_DEMO_INVOICE_ID,
  APP_REVIEW_DEMO_PAID_INVOICE_ID,
  APP_REVIEW_DEMO_SHIFT_ID,
  invoiceListFromDemoCatalog,
  marketplaceShiftFromDemoCatalog,
  workerShiftDetailsFromDemoCatalog,
  type AppReviewDemoCatalog,
} from '../app-review-demo';

const root = path.join(__dirname, '../../../..');

function source(relativePath: string): string {
  return readFileSync(path.join(root, relativePath), 'utf8');
}

const ISO_OFFSET =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?\+00:00$/;

const catalog: AppReviewDemoCatalog = {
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
    starts_at: '2030-01-15T08:00:00.000000+00:00',
    ends_at: '2030-01-15T16:00:00.000000+00:00',
    hourly_rate_minor: 1800,
    currency: 'EUR',
    status: 'published',
    actions_allowed: true,
  },
  ended_shift: {
    id: APP_REVIEW_DEMO_ENDED_SHIFT_ID,
    label: 'APP REVIEW DEMO — NOT A LIVE SHIFT',
    title: 'Completed sample shift — submit hours',
    organization_name: 'Demo Care Facility (sample)',
    location_name: 'Sample ward',
    required_role: 'registered_nurse',
    starts_at: '2030-01-05T08:00:00.000000+00:00',
    ends_at: '2030-01-05T16:00:00.000000+00:00',
    hourly_rate_minor: 1800,
    currency: 'EUR',
    status: 'published',
    actions_allowed: true,
  },
  timesheet: {
    id: '00000000-0000-4000-8000-000000000002',
    label: 'APP REVIEW DEMO — NOT A REAL TIMESHEET',
    status: 'approved',
    submitted_minutes: 450,
    approved_minutes: 450,
    actions_allowed: true,
  },
  invoice: {
    id: APP_REVIEW_DEMO_INVOICE_ID,
    label: 'APP REVIEW DEMO — NOT A REAL INVOICE',
    status: 'open',
    amount_minor: 3400,
    currency: 'EUR',
    due_at: '2030-01-22T00:00:00.000000+00:00',
    paid_at: null,
    actions_allowed: true,
    checkout_allowed: false,
  },
  paid_invoice: {
    id: APP_REVIEW_DEMO_PAID_INVOICE_ID,
    label: 'APP REVIEW DEMO — NOT A REAL INVOICE',
    status: 'paid',
    amount_minor: 2700,
    currency: 'EUR',
    due_at: '2030-01-12T00:00:00.000000+00:00',
    paid_at: '2030-01-13T00:00:00.000000+00:00',
    actions_allowed: false,
    checkout_allowed: false,
  },
};

describe('app review demo catalog timestamps', () => {
  it('serializes catalog timestamps through ISO helpers instead of Postgres text', () => {
    const patch = source(
      'supabase/deferred_migrations/20261222160000_app_review_demo_catalog_iso_timestamps.sql',
    );
    const isolated = source(
      'supabase/deferred_migrations/20261222143000_app_review_demo_isolated_access.sql',
    );

    for (const sql of [patch, isolated]) {
      expect(sql).toContain('app_review_demo_iso8601');
      expect(sql).toContain('+00:00');
      expect(sql).not.toContain("starts_at', v_upcoming_start::text");
      expect(sql).not.toContain("due_at', (timezone('utc', now()) + interval '7 days')::text");
      expect(sql).toContain("'amount_minor', 3400");
      expect(sql).toContain("'status', v_state.unpaid_invoice_status");
      expect(sql).toContain('app_review_demo_require_worker');
    }
  });

  it('keeps mapped Home, shift and invoice timestamps as ISO strings', () => {
    const shift = marketplaceShiftFromDemoCatalog(catalog);
    const detail = workerShiftDetailsFromDemoCatalog(catalog);
    const invoices = invoiceListFromDemoCatalog(catalog, 'worker-1');

    expect(shift.starts_at).toMatch(ISO_OFFSET);
    expect(shift.ends_at).toMatch(ISO_OFFSET);
    expect(detail.starts_at).toBe(catalog.shift.starts_at);
    expect(invoices[0]?.due_at).toBe(catalog.invoice.due_at);
    expect(invoices[0]?.paid_at).toBeNull();
    expect(invoices[1]?.paid_at).toBe(catalog.paid_invoice?.paid_at);
    expect(invoices[0]?.shift_assignments?.shifts?.starts_at).toBe(
      catalog.ended_shift?.starts_at,
    );
  });
});
