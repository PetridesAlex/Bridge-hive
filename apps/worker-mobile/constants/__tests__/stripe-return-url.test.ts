import { readFileSync } from 'node:fs';
import { join } from 'node:path';

describe('Stripe PaymentSheet return URL / urlScheme', () => {
  it('documents scheme-only urlScheme and valid returnURL for standalone builds', () => {
    const source = readFileSync(join(__dirname, '../stripe.ts'), 'utf8');
    expect(source).toContain("APP_URL_SCHEME = 'bridgehive'");
    expect(source).toContain('${APP_URL_SCHEME}://stripe-redirect');
    // Must not pass bare Linking.createURL('') as standalone urlScheme.
    expect(source).toMatch(
      /getStripeUrlScheme[\s\S]*?Constants\.appOwnership === 'expo'[\s\S]*?: APP_URL_SCHEME/,
    );
  });

  it('keeps app.json scheme aligned', () => {
    const app = JSON.parse(
      readFileSync(join(__dirname, '../../app.json'), 'utf8'),
    ) as { expo: { scheme: string } };
    expect(app.expo.scheme).toBe('bridgehive');
  });
});
