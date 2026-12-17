import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import {
  BRIDGE_HIVE_PRODUCTION_SUPABASE_REF,
  BRIDGE_HIVE_TEST_SUPABASE_REF,
  isBridgeHiveTestSupabaseUrl,
  parseStripePaymentsMode,
  stagingStripePaymentsConfigured,
} from '@bridge-hive/domain';

describe('staging payment mode configuration', () => {
  const testUrl = `https://${BRIDGE_HIVE_TEST_SUPABASE_REF}.supabase.co`;
  const prodUrl = `https://${BRIDGE_HIVE_PRODUCTION_SUPABASE_REF}.supabase.co`;

  it('parses staging distinctly from sandbox and live', () => {
    expect(parseStripePaymentsMode('staging')).toBe('staging');
    expect(parseStripePaymentsMode('sandbox')).toBe('sandbox');
    expect(parseStripePaymentsMode('live')).toBe('live');
    expect(parseStripePaymentsMode(undefined)).toBe('live');
  });

  it('accepts only Bridge-Hive-Test Supabase hosts', () => {
    expect(isBridgeHiveTestSupabaseUrl(testUrl)).toBe(true);
    expect(isBridgeHiveTestSupabaseUrl(prodUrl)).toBe(false);
    expect(isBridgeHiveTestSupabaseUrl('https://example.supabase.co')).toBe(false);
    expect(isBridgeHiveTestSupabaseUrl('')).toBe(false);
  });

  it('accepts Bridge-Hive-Test + pk_test_ only', () => {
    expect(
      stagingStripePaymentsConfigured({
        supabaseUrl: testUrl,
        publishableKey: 'pk_test_staging_ok',
      }),
    ).toBe(true);
  });

  it('rejects production Supabase even with pk_test_', () => {
    expect(
      stagingStripePaymentsConfigured({
        supabaseUrl: prodUrl,
        publishableKey: 'pk_test_staging_ok',
      }),
    ).toBe(false);
  });

  it('rejects Live publishable keys on Test Supabase', () => {
    expect(
      stagingStripePaymentsConfigured({
        supabaseUrl: testUrl,
        publishableKey: 'pk_live_must_fail',
      }),
    ).toBe(false);
  });

  it('documents staging-bridge-hive-test EAS profile targeting Test + sdk-54', () => {
    const eas = JSON.parse(
      readFileSync(join(__dirname, '../../eas.json'), 'utf8'),
    ) as {
      build: Record<
        string,
        {
          environment?: string;
          channel?: string;
          ios?: { image?: string };
          env?: Record<string, string>;
        }
      >;
    };
    const profile = eas.build['staging-bridge-hive-test'];
    expect(profile).toBeDefined();
    expect(profile.environment).toBe('development');
    expect(profile.channel).toBe('staging-bridge-hive-test');
    expect(profile.ios?.image).toBe('sdk-54');
    expect(profile.env?.EXPO_PUBLIC_SUPABASE_URL).toContain(
      BRIDGE_HIVE_TEST_SUPABASE_REF,
    );
    expect(profile.env?.EXPO_PUBLIC_SUPABASE_URL).not.toContain(
      BRIDGE_HIVE_PRODUCTION_SUPABASE_REF,
    );
    expect(profile.env?.EXPO_PUBLIC_STRIPE_PAYMENTS_MODE).toBe('staging');
  });
});
