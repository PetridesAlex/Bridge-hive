import { readFileSync } from 'node:fs';
import path from 'node:path';

import {
  COMMISSION_AUTO_CONSENT_SUMMARY_EN,
  WORKER_COMMISSION_AUTO_CONSENT_VERSION,
} from '@bridge-hive/domain';

import { el } from '@/i18n/translations/el';
import { en } from '@/i18n/translations/en';

const root = path.join(__dirname, '../../../..');

function source(relativePath: string): string {
  return readFileSync(path.join(root, relativePath), 'utf8');
}

describe('payment method information card', () => {
  const screen = source('apps/worker-mobile/app/(tabs)/profile/payment-method.tsx');

  it('keeps the recorded consent version and full pre-consent disclosure', () => {
    expect(WORKER_COMMISSION_AUTO_CONSENT_VERSION).toBe('commission-auto-v1');
    expect(COMMISSION_AUTO_CONSENT_SUMMARY_EN).toMatch(/17%/);
    expect(COMMISSION_AUTO_CONSENT_SUMMARY_EN).toMatch(/10 calendar days/);
    expect(screen).toContain('WORKER_COMMISSION_AUTO_CONSENT_VERSION');
    expect(screen).toContain('<ConsentPoints />');
    expect(screen).toContain("t('payments.authorizeAutomatic')");
    expect(screen).toContain("t('payments.authorizeSwitch')");
  });

  it('uses compact commission copy without implying collection is enabled or paid', () => {
    expect(en.payments.commissionPaymentsTitle).toBe('Commission payments');
    expect(en.payments.commissionPointRate).toBe(
      '17% commission on approved completed work.',
    );
    expect(en.payments.commissionPointCharge).toBe(
      'With your authorization, your saved card may be charged when an invoice is issued.',
    );
    expect(en.payments.commissionPointDue).toBe(
      'Payment is due 10 calendar days after issue.',
    );
    expect(en.payments.commissionManualRecovery).toBe(
      'If payment fails, open the invoice to pay manually.',
    );
    expect(en.payments.howItWorksBody).toContain(
      'A failed automatic attempt does not create another invoice or extend the payment deadline.',
    );
    expect(en.payments.commissionPointCharge).toMatch(/may be charged/);
    expect(en.payments.commissionPaymentsTitle).not.toMatch(/enabled|paid/i);
  });

  it('provides equivalent Greek copy for the compact card and expansion', () => {
    expect(el.payments.commissionPaymentsTitle).toBe('Πληρωμές προμήθειας');
    expect(el.payments.commissionPointRate).toMatch(/17%/);
    expect(el.payments.commissionPointDue).toMatch(/10/);
    expect(el.payments.commissionManualRecovery.length).toBeGreaterThan(0);
    expect(el.payments.howItWorks).toBe('Πώς λειτουργεί');
    expect(el.payments.howItWorksBody).toMatch(/προθεσμία/);
  });

  it('keeps expand/collapse accessibility and existing save, update, and withdraw handlers', () => {
    expect(screen).toContain('accessibilityState={{ expanded: howOpen }}');
    expect(screen).toContain("accessibilityRole=\"button\"");
    expect(screen).toContain('minHeight: touchTarget');
    expect(screen).toContain("alignSelf: 'stretch'");
    const infoSupport = screen.slice(
      screen.indexOf('infoSupport:'),
      screen.indexOf('howToggle:'),
    );
    expect(infoSupport).not.toContain('lineHeight');
    expect(screen).toContain('startWorkerPaymentSetupSheet');
    expect(screen).toContain('confirmWorkerPaymentAuthorization');
    expect(screen).toContain('revokeWorkerPaymentAuthorization');
    expect(screen).toContain("t('payments.updateCard')");
    expect(screen).toContain("t('payments.withdrawAuthorization')");
    expect(screen).toContain("t('payments.saveCardAuthorize')");
    expect(screen).toContain('setBusy(true)');
    expect(screen).toContain('setError(');
  });
});
