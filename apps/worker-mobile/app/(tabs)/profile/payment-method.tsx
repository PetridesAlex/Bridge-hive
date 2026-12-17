import {
  WORKER_COMMISSION_AUTO_CONSENT_VERSION,
} from '@bridge-hive/domain';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import React, { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';

import { Banner } from '@/components/ui/Banner';
import { AppScreen } from '@/components/ui/AppScreen';
import { PremiumActionButton } from '@/components/ui/PremiumActionButton';
import { ScreenHeader } from '@/components/ui/ScreenHeader';
import {
  STRIPE_MERCHANT_COUNTRY_CODE,
  getPaymentSheetReturnUrl,
  isStripePaymentsConfigured,
  isStripeTestPublishableKey,
} from '@/constants/stripe';
import { colors, radii, spacing, typography } from '@/constants/theme';
import { useTranslation } from '@/i18n/locale-provider';
import {
  COMMISSION_AUTO_CONSENT_SUMMARY,
  confirmWorkerPaymentAuthorization,
  formatCardLabel,
  getCommissionPaymentAuthorization,
  revokeWorkerPaymentAuthorization,
  startWorkerPaymentSetupSheet,
  type CommissionPaymentAuthorization,
} from '@/lib/payment-authorization';
import { useStripe } from '@/lib/stripe-native';
import { useAuth } from '@/providers/AuthProvider';

export default function PaymentMethodScreen() {
  const { t } = useTranslation();
  const { canPerformLiveMarketplaceActions, isAppReviewDemo } = useAuth();
  const { initPaymentSheet, presentPaymentSheet } = useStripe();
  const stripeConfigured = isStripePaymentsConfigured();

  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const [authz, setAuthz] = useState<CommissionPaymentAuthorization | null>(null);
  const [authorizeChecked, setAuthorizeChecked] = useState(false);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(undefined);
    const result = await getCommissionPaymentAuthorization();
    setLoading(false);
    if (result.error) {
      setError(result.error);
      return;
    }
    setAuthz(result.data);
    setAuthorizeChecked(Boolean(result.data?.hasActiveAuthorization));
  }, []);

  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh]),
  );

  const onSaveCard = async () => {
    if (isAppReviewDemo) {
      setError('Demonstration accounts cannot save live payment methods.');
      return;
    }
    if (!canPerformLiveMarketplaceActions || !stripeConfigured) {
      setError('Card setup is temporarily unavailable.');
      return;
    }
    if (!authorizeChecked) {
      setError(
        'Tick the authorization box before saving a card for automatic commission collection.',
      );
      return;
    }

    setBusy(true);
    setError(undefined);

    const bootstrap = await startWorkerPaymentSetupSheet();
    if (bootstrap.error || !bootstrap.data) {
      setBusy(false);
      setError(bootstrap.error ?? 'Card setup is temporarily unavailable.');
      return;
    }

    const { error: initError } = await initPaymentSheet({
      merchantDisplayName: 'Bridge Hive',
      customerId: bootstrap.data.customerId,
      customerSessionClientSecret: bootstrap.data.customerSessionClientSecret,
      setupIntentClientSecret: bootstrap.data.setupIntentClientSecret,
      allowsDelayedPaymentMethods: false,
      returnURL: getPaymentSheetReturnUrl('payment-method'),
      applePay: { merchantCountryCode: STRIPE_MERCHANT_COUNTRY_CODE },
      googlePay: {
        merchantCountryCode: STRIPE_MERCHANT_COUNTRY_CODE,
        testEnv: isStripeTestPublishableKey(),
      },
    });

    if (initError) {
      setBusy(false);
      setError(initError.message || 'Card setup is temporarily unavailable.');
      return;
    }

    const { error: presentError } = await presentPaymentSheet();
    if (presentError) {
      setBusy(false);
      if (presentError.code !== 'Canceled') {
        setError(presentError.message || 'Card was not saved.');
      }
      return;
    }

    const confirmed = await confirmWorkerPaymentAuthorization({
      setupIntentId: bootstrap.data.setupIntentId,
      authorize: true,
      consentVersion: bootstrap.data.consentVersion || WORKER_COMMISSION_AUTO_CONSENT_VERSION,
    });
    setBusy(false);

    if (!confirmed.ok) {
      setError(confirmed.error ?? 'Could not save authorization.');
      return;
    }

    await refresh();
  };

  const onRevoke = async () => {
    setBusy(true);
    setError(undefined);
    const result = await revokeWorkerPaymentAuthorization();
    setBusy(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    await refresh();
  };

  return (
    <AppScreen edges={['top']} contentKind="detail">
      <ScreenHeader
        title={t('payments.paymentMethodTitle')}
        showBack
        onBack={() => router.back()}
      />

      {loading ? (
        <ActivityIndicator color={colors.navy} style={{ marginTop: spacing.xl }} />
      ) : (
        <View style={styles.body}>
          <Banner
            variant="info"
            title={t('payments.autoCollectTitle')}
            body={COMMISSION_AUTO_CONSENT_SUMMARY}
          />

          {authz?.hasActiveAuthorization ? (
            <View style={styles.card}>
              <View style={styles.cardRow}>
                <Ionicons name="card" size={22} color={colors.navy} />
                <View style={styles.cardCopy}>
                  <Text style={styles.cardTitle}>
                    {formatCardLabel({
                      cardBrand: authz.cardBrand,
                      cardLast4: authz.cardLast4,
                    })}
                  </Text>
                  <Text style={styles.cardHint}>
                    {t('payments.authorizedForCommission')}
                  </Text>
                </View>
              </View>
              <PremiumActionButton
                label={t('payments.updateCard')}
                loading={busy}
                onPress={() => void onSaveCard()}
                icon="card-outline"
              />
              <Pressable
                onPress={() => void onRevoke()}
                disabled={busy}
                style={styles.revoke}
                accessibilityRole="button"
              >
                <Text style={styles.revokeText}>
                  {t('payments.withdrawAuthorization')}
                </Text>
              </Pressable>
            </View>
          ) : (
            <View style={styles.card}>
              <Text style={styles.consentLabel}>
                {t('payments.authorizeAutomatic')}
              </Text>
              <View style={styles.switchRow}>
                <Text style={styles.switchCopy}>
                  {t('payments.authorizeSwitch')}
                </Text>
                <Switch
                  value={authorizeChecked}
                  onValueChange={setAuthorizeChecked}
                  trackColor={{ false: colors.border, true: colors.teal }}
                  thumbColor={colors.white}
                />
              </View>
              <PremiumActionButton
                label={t('payments.saveCardAuthorize')}
                loading={busy}
                onPress={() => void onSaveCard()}
                icon="card-outline"
                disabled={!authorizeChecked}
              />
            </View>
          )}

          {error ? <Text style={styles.error}>{error}</Text> : null}

          <Pressable
            onPress={() =>
              router.push('/profile/support' as never)
            }
            style={styles.help}
          >
            <Text style={styles.helpText}>{t('payments.needHelp')}</Text>
          </Pressable>
        </View>
      )}
    </AppScreen>
  );
}

const styles = StyleSheet.create({
  body: {
    paddingTop: spacing.md,
    gap: spacing.lg,
  },
  card: {
    backgroundColor: colors.card,
    borderRadius: radii.lg,
    padding: spacing.lg,
    gap: spacing.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  cardRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  cardCopy: { flex: 1, gap: 4 },
  cardTitle: {
    fontFamily: typography.fonts.displaySemibold,
    fontSize: typography.size.md,
    color: colors.navy,
  },
  cardHint: {
    fontFamily: typography.fonts.regular,
    fontSize: typography.size.sm,
    color: colors.textSecondary,
  },
  consentLabel: {
    fontFamily: typography.fonts.displaySemibold,
    fontSize: typography.size.md,
    color: colors.navy,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  switchCopy: {
    flex: 1,
    fontFamily: typography.fonts.regular,
    fontSize: typography.size.sm,
    color: colors.textSecondary,
    lineHeight: 20,
  },
  revoke: { alignItems: 'center', paddingVertical: spacing.sm },
  revokeText: {
    fontFamily: typography.fonts.semibold,
    fontSize: typography.size.sm,
    color: colors.error,
  },
  error: {
    fontFamily: typography.fonts.regular,
    fontSize: typography.size.sm,
    color: colors.error,
  },
  help: { paddingVertical: spacing.sm },
  helpText: {
    fontFamily: typography.fonts.semibold,
    fontSize: typography.size.sm,
    color: colors.tealStrong,
    textAlign: 'center',
  },
});
