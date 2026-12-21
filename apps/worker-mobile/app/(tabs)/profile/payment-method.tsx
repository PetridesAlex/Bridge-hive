import {
  WORKER_COMMISSION_AUTO_CONSENT_VERSION,
} from '@bridge-hive/domain';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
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

import { AppScreen } from '@/components/ui/AppScreen';
import { PremiumActionButton } from '@/components/ui/PremiumActionButton';
import { ScreenHeader } from '@/components/ui/ScreenHeader';
import { StatusBadge } from '@/components/ui/StatusBadge';
import {
  STRIPE_MERCHANT_COUNTRY_CODE,
  getPaymentSheetReturnUrl,
  isStripePaymentsConfigured,
  isStripeTestPublishableKey,
} from '@/constants/stripe';
import { colors, radii, spacing, touchTarget, typography } from '@/constants/theme';
import { useTranslation } from '@/i18n/locale-provider';
import {
  COMMISSION_AUTO_CONSENT_POINTS,
  confirmWorkerPaymentAuthorization,
  formatCardLabel,
  getCommissionPaymentAuthorization,
  revokeWorkerPaymentAuthorization,
  startWorkerPaymentSetupSheet,
  type CommissionPaymentAuthorization,
} from '@/lib/payment-authorization';
import { useStripe } from '@/lib/stripe-native';
import { useAuth } from '@/providers/AuthProvider';

function formatExpiry(month?: number | null, year?: number | null) {
  if (!month || !year) return null;
  return `${String(month).padStart(2, '0')}/${year}`;
}

function ConsentPoints() {
  return (
    <View style={styles.points}>
      {COMMISSION_AUTO_CONSENT_POINTS.map((point) => (
        <View key={point} style={styles.pointRow}>
          <View style={styles.pointMark} />
          <Text style={styles.pointText}>{point}</Text>
        </View>
      ))}
    </View>
  );
}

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

  const expiry = formatExpiry(authz?.cardExpMonth, authz?.cardExpYear);

  return (
    <AppScreen edges={['top']} contentKind="detail" clearTabBar>
      <ScreenHeader
        title={t('payments.paymentMethodTitle')}
        subtitle={t('payments.paymentMethodLead')}
        showBack
        titleSize="detail"
        backFallback="/(tabs)/profile"
        onBack={() => router.back()}
      />

      {loading ? (
        <ActivityIndicator color={colors.navy} style={{ marginTop: spacing.xl }} />
      ) : (
        <View style={styles.body}>
          {authz?.hasActiveAuthorization ? (
            <View style={styles.cardShell}>
              <LinearGradient
                pointerEvents="none"
                colors={[
                  'rgba(11, 42, 67, 0.05)',
                  'rgba(20, 169, 181, 0.10)',
                  'rgba(224, 170, 24, 0.10)',
                ]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={StyleSheet.absoluteFillObject}
              />
              <View style={styles.cardHead}>
                <LinearGradient
                  colors={[colors.navy, colors.tealStrong]}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={styles.cardMark}
                >
                  <Ionicons name="card" size={18} color={colors.yellow} />
                </LinearGradient>
                <View style={styles.cardHeadCopy}>
                  <Text style={styles.kicker}>{t('payments.savedCard')}</Text>
                  <Text style={styles.cardTitle}>
                    {formatCardLabel({
                      cardBrand: authz.cardBrand,
                      cardLast4: authz.cardLast4,
                    })}
                  </Text>
                  {expiry ? (
                    <Text style={styles.cardHint}>
                      {t('payments.cardExpires')} {expiry}
                    </Text>
                  ) : null}
                </View>
              </View>
              <StatusBadge
                label={t('payments.authorizedBadge')}
                tone="success"
                icon="checkmark-circle"
              />
              <Text style={styles.cardHint}>
                {t('payments.authorizedForCommission')}
              </Text>
              <PremiumActionButton
                label={t('payments.updateCard')}
                loading={busy}
                onPress={() => void onSaveCard()}
                icon="card-outline"
              />
            </View>
          ) : null}

          <View style={styles.card}>
            <Text style={styles.sectionTitle}>{t('payments.autoCollectTitle')}</Text>
            <ConsentPoints />
          </View>

          {authz?.hasActiveAuthorization ? (
            <Pressable
              onPress={() => void onRevoke()}
              disabled={busy}
              style={styles.withdraw}
              accessibilityRole="button"
              accessibilityLabel={t('payments.withdrawAuthorization')}
            >
              <Ionicons name="close-circle-outline" size={18} color={colors.error} />
              <Text style={styles.withdrawText}>
                {t('payments.withdrawAuthorization')}
              </Text>
            </Pressable>
          ) : (
            <View style={styles.card}>
              <Text style={styles.sectionTitle}>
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
            onPress={() => router.push('/profile/support' as never)}
            style={styles.help}
            accessibilityRole="link"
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
  cardShell: {
    backgroundColor: colors.card,
    borderRadius: radii.xl,
    padding: spacing.lg,
    gap: spacing.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    overflow: 'hidden',
  },
  card: {
    backgroundColor: colors.card,
    borderRadius: radii.xl,
    padding: spacing.lg,
    gap: spacing.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  cardHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  cardMark: {
    width: 44,
    height: 44,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardHeadCopy: { flex: 1, gap: 2, minWidth: 0 },
  kicker: {
    fontFamily: typography.fonts.semibold,
    fontSize: 11,
    letterSpacing: 0.8,
    textTransform: 'uppercase',
    color: colors.tealStrong,
  },
  cardTitle: {
    fontFamily: typography.fonts.displaySemibold,
    fontSize: typography.size.lg,
    color: colors.navy,
  },
  cardHint: {
    fontFamily: typography.fonts.regular,
    fontSize: typography.size.sm,
    color: colors.textSecondary,
    lineHeight: 20,
  },
  sectionTitle: {
    fontFamily: typography.fonts.displaySemibold,
    fontSize: typography.size.md,
    color: colors.navy,
  },
  points: { gap: spacing.sm },
  pointRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
  },
  pointMark: {
    width: 6,
    height: 6,
    borderRadius: 3,
    marginTop: 7,
    backgroundColor: colors.teal,
  },
  pointText: {
    flex: 1,
    fontFamily: typography.fonts.regular,
    fontSize: typography.size.sm,
    color: colors.textSecondary,
    lineHeight: 20,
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
  withdraw: {
    minHeight: touchTarget,
    borderRadius: radii.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.error,
    backgroundColor: colors.errorLight,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
  },
  withdrawText: {
    flexShrink: 1,
    fontFamily: typography.fonts.semibold,
    fontSize: typography.size.sm,
    color: colors.error,
    textAlign: 'center',
  },
  error: {
    fontFamily: typography.fonts.regular,
    fontSize: typography.size.sm,
    color: colors.error,
  },
  help: {
    minHeight: touchTarget,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing.sm,
  },
  helpText: {
    fontFamily: typography.fonts.semibold,
    fontSize: typography.size.sm,
    color: colors.tealStrong,
    textAlign: 'center',
  },
});
