import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { router } from 'expo-router';
import {
  appRouteFromPushData,
  formatInvoiceDeadlineUtc,
  isInvoiceDueSoonWarningWindow,
  shiftRouteFromPushData,
} from '@bridge-hive/domain';

import { useTabBarScrollInset } from '@/components/navigation/AnimatedTabBar';
import { BillingRestrictionAlert } from '@/components/notifications/BillingRestrictionAlert';
import { ShiftNotificationCard } from '@/components/notifications/ShiftNotificationCard';
import { AppScreen } from '@/components/ui/AppScreen';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { ScreenHeader } from '@/components/ui/ScreenHeader';
import { SkeletonCard } from '@/components/ui/Skeleton';
import { colors, radii, spacing, typography } from '@/constants/theme';
import { useBillingRestriction } from '@/hooks/useBillingRestriction';
import { useInvoices } from '@/hooks/useInvoices';
import { useTranslation } from '@/i18n/locale-provider';
import {
  demoNotificationRoute,
  fetchAppReviewDemoCatalog,
  notificationsFromDemoCatalog,
} from '@/lib/app-review-demo';
import {
  getMyNotifications,
  markNotificationRead,
  type Notification,
} from '@/lib/queries';
import type { BillingRestrictionSummary } from '@/lib/invoices';
import { useAuth } from '@/providers/AuthProvider';
import { supabase } from '@/lib/supabase';

function startOfToday(): Date {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
}

async function loadShiftAvailability(shiftIds: string[]): Promise<Map<string, boolean>> {
  if (shiftIds.length === 0) return new Map();
  const { data, error } = await supabase.rpc(
    'get_my_shift_alert_availability' as never,
    { p_shift_ids: shiftIds } as never,
  );
  const rows: unknown = data;
  if (error || !Array.isArray(rows)) return new Map();
  const available = new Map<string, boolean>();
  for (const row of rows) {
    if (!row || typeof row !== 'object') continue;
    const shiftId = (row as { shift_id?: unknown }).shift_id;
    const isAvailable = (row as { available?: unknown }).available;
    if (typeof shiftId === 'string') available.set(shiftId, Boolean(isAvailable));
  }
  return available;
}

type BillingAlert = {
  id: string;
  title: string;
  body: string;
  href: string;
  tone: 'money' | 'danger';
};

export default function NotificationsScreen() {
  const { user, isVerified, isAppReviewDemo } = useAuth();
  const { t } = useTranslation();
  const tabScrollInset = useTabBarScrollInset(spacing.xl);
  const { allInvoices, refresh: refreshInvoices } = useInvoices(user?.id);
  const {
    summary: restrictionSummary,
    isRestricted,
    refresh: refreshRestriction,
  } = useBillingRestriction(isVerified && !isAppReviewDemo);
  const [items, setItems] = useState<Notification[]>([]);
  const [availability, setAvailability] = useState<Map<string, boolean>>(new Map());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string>();

  const billingAlerts = useMemo(() => {
    const alerts: BillingAlert[] = [];
    const pastDue = allInvoices.filter((invoice) => invoice.status === 'past_due');
    for (const invoice of pastDue) {
      alerts.push({
        id: `invoice-past-due-${invoice.id}`,
        title: t('notifications.pastDueInvoiceTitle'),
        body: t('notifications.pastDueInvoiceBody'),
        href: `/invoices/${invoice.id}`,
        tone: 'danger',
      });
    }

    const processing = allInvoices.filter(
      (invoice) => invoice.status === 'payment_processing',
    );
    for (const invoice of processing) {
      alerts.push({
        id: `invoice-processing-${invoice.id}`,
        title: t('notifications.paymentProcessingTitle'),
        body: t('notifications.paymentProcessingBody'),
        href: `/invoices/${invoice.id}`,
        tone: 'money',
      });
    }

    const dueSoonOpen = allInvoices
      .filter(
        (invoice) =>
          invoice.status === 'open' && isInvoiceDueSoonWarningWindow(invoice.due_at),
      )
      .sort(
        (a, b) => new Date(a.due_at).getTime() - new Date(b.due_at).getTime(),
      );

    if (dueSoonOpen.length === 1) {
      const invoice = dueSoonOpen[0]!;
      const deadline = formatInvoiceDeadlineUtc(invoice.due_at);
      alerts.push({
        id: `invoice-due-soon-${invoice.id}`,
        title: t('notifications.dueSoonTitle'),
        body: t('notifications.dueSoonBody', { deadline }),
        href: `/invoices/${invoice.id}`,
        tone: 'money',
      });
    } else if (dueSoonOpen.length > 1) {
      const earliest = dueSoonOpen[0]!;
      const deadline = formatInvoiceDeadlineUtc(earliest.due_at);
      alerts.push({
        id: `invoice-due-soon-summary`,
        title: t('notifications.dueSoonTitle'),
        body: t('notifications.dueSoonBodyMany', { deadline }),
        href: '/invoices',
        tone: 'money',
      });
    }
    return alerts;
  }, [allInvoices, t]);

  const refresh = useCallback(async () => {
    if (!user?.id) return;
    setLoading(true);
    setError(undefined);
    if (isAppReviewDemo) {
      const catalog = await fetchAppReviewDemoCatalog();
      void refreshInvoices();
      if (catalog.error || !catalog.data) {
        setError(catalog.error ?? 'Could not load demonstration notifications.');
        setItems([]);
      } else {
        setItems(notificationsFromDemoCatalog(catalog.data, user.id));
      }
      setLoading(false);
      return;
    }
    const result = await getMyNotifications(user.id);
    void refreshInvoices();
    void refreshRestriction();
    if (result.error) setError(result.error);
    else {
      setItems(result.data);
      const shiftIds = result.data
        .map((item) => shiftRouteFromPushData(item.data)?.replace('/shifts/', '') ?? null)
        .filter((id): id is string => Boolean(id));
      setAvailability(await loadShiftAvailability(shiftIds));
    }
    setLoading(false);
  }, [isAppReviewDemo, refreshInvoices, refreshRestriction, user?.id]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const onOpen = async (item: Notification) => {
    const route = isAppReviewDemo
      ? demoNotificationRoute(item.data)
      : appRouteFromPushData(item.data);
    if (!item.read_at && !isAppReviewDemo) {
      await markNotificationRead(item.id);
      void refresh();
    }
    if (route) router.push(route as never);
  };

  const sections = useMemo(() => {
    const today = startOfToday().getTime();
    const todays: Notification[] = [];
    const earlier: Notification[] = [];
    for (const item of items) {
      if (new Date(item.created_at).getTime() >= today) todays.push(item);
      else earlier.push(item);
    }
    return [
      { title: t('notifications.today'), data: todays },
      { title: t('notifications.earlier'), data: earlier },
    ].filter((s) => s.data.length > 0);
  }, [items, t]);

  const flat = useMemo(() => {
    const rows: (
      | { type: 'header'; title: string }
      | { type: 'restriction'; summary: BillingRestrictionSummary }
      | { type: 'billing'; alert: BillingAlert }
      | { type: 'item'; item: Notification }
    )[] = [];
    const showRestriction = isRestricted && restrictionSummary;
    if (billingAlerts.length > 0 || showRestriction) {
      rows.push({ type: 'header', title: t('notifications.actionNeeded') });
      if (showRestriction) rows.push({ type: 'restriction', summary: restrictionSummary });
      for (const alert of billingAlerts) rows.push({ type: 'billing', alert });
    }
    for (const section of sections) {
      rows.push({ type: 'header', title: section.title });
      for (const item of section.data) rows.push({ type: 'item', item });
    }
    return rows;
  }, [billingAlerts, isRestricted, restrictionSummary, sections, t]);

  const listEmpty = items.length === 0 && billingAlerts.length === 0 && !isRestricted;

  return (
    <AppScreen scroll={false} edges={['top']}>
      <ScreenHeader
        title={t('notifications.title')}
        showBack
        backFallback="/(tabs)/profile"
      />
      {loading && listEmpty ? (
        <View style={styles.list}>
          <SkeletonCard lines={2} />
          <SkeletonCard lines={2} />
        </View>
      ) : error && listEmpty ? (
        <ErrorState title={t('notifications.loadError')} onRetry={refresh} />
      ) : (
        <FlatList
          data={flat}
          keyExtractor={(row, index) => {
            if (row.type === 'header') return `h-${row.title}`;
            if (row.type === 'restriction') return 'billing-restriction';
            if (row.type === 'billing') return row.alert.id;
            return row.item.id + String(index);
          }}
          contentContainerStyle={[styles.list, { paddingBottom: tabScrollInset }]}
          refreshControl={<RefreshControl refreshing={loading} onRefresh={refresh} />}
          ListEmptyComponent={
            <EmptyState
              title={t('notifications.empty')}
              description={t('notifications.emptyBody')}
            />
          }
          renderItem={({ item: row, index }) => {
            if (row.type === 'header') {
              return (
                <View style={styles.sectionRow}>
                  <View style={styles.sectionDot} />
                  <Text style={styles.section}>{row.title}</Text>
                </View>
              );
            }
            if (row.type === 'restriction') {
              return <BillingRestrictionAlert summary={row.summary} />;
            }
            if (row.type === 'billing') {
              const alert = row.alert;
              const danger = alert.tone === 'danger';
              const cta =
                alert.href === '/invoices'
                  ? t('notifications.viewInvoices')
                  : t('notifications.viewInvoice');
              if (!danger) {
                return (
                  <Pressable
                    onPress={() => router.push(alert.href as never)}
                    style={styles.billingNotice}
                    accessibilityRole="button"
                    accessibilityLabel={alert.title}
                  >
                    <View style={styles.noticeRail} />
                    <View style={styles.noticeIcon}>
                      <Ionicons name="time" size={16} color={colors.honeyStrong} />
                    </View>
                    <View style={styles.body}>
                      <Text style={[styles.title, styles.titleUnread, styles.noticeTitle]}>
                        {alert.title}
                      </Text>
                      <Text style={styles.noticeBody} numberOfLines={2}>
                        {alert.body}
                      </Text>
                    </View>
                    <Ionicons name="chevron-forward" size={16} color={colors.honeyStrong} />
                  </Pressable>
                );
              }
              return (
                <Pressable
                  onPress={() => router.push(alert.href as never)}
                  style={[styles.billingCard, styles.billingCardDanger]}
                  accessibilityRole="button"
                  accessibilityLabel={alert.title}
                >
                  <LinearGradient
                    colors={[colors.error, '#B02A37']}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 1 }}
                    style={styles.billingIcon}
                  >
                    <Ionicons name="receipt" size={18} color={colors.white} />
                  </LinearGradient>
                  <View style={styles.body}>
                    <Text style={[styles.billingEyebrow, { color: colors.error }]}>
                      {t('invoices.pastDue')}
                    </Text>
                    <Text style={[styles.title, styles.titleUnread]}>{alert.title}</Text>
                    <Text style={styles.text} numberOfLines={3}>
                      {alert.body}
                    </Text>
                    <Text style={styles.billingCta}>{cta}</Text>
                  </View>
                  <Ionicons name="chevron-forward" size={16} color={colors.error} />
                </Pressable>
              );
            }
            const item = row.item;
            const shiftPath = shiftRouteFromPushData(item.data);
            const shiftId =
              shiftPath && shiftPath.startsWith('/shifts/') && !shiftPath.includes('?')
                ? shiftPath.replace('/shifts/', '')
                : null;
            const unavailable = shiftId ? availability.get(shiftId) === false : false;
            return (
              <ShiftNotificationCard
                item={item}
                unavailable={unavailable}
                index={index}
                onPress={() => void onOpen(item)}
              />
            );
          }}
        />
      )}
    </AppScreen>
  );
}

const styles = StyleSheet.create({
  list: {
    paddingBottom: spacing.huge,
    gap: spacing.md,
  },
  sectionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: spacing.sm,
    marginBottom: 2,
  },
  sectionDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: colors.tealStrong,
  },
  section: {
    fontFamily: typography.fonts.bold,
    fontSize: 12,
    letterSpacing: 0.8,
    textTransform: 'uppercase',
    color: colors.tealStrong,
  },
  billingCard: {
    backgroundColor: colors.yellow,
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderWidth: 1,
    borderColor: colors.honeyStrong,
    flexDirection: 'row',
    gap: 12,
    alignItems: 'center',
  },
  billingNotice: {
    backgroundColor: colors.white,
    borderRadius: 16,
    paddingVertical: 14,
    paddingRight: 14,
    paddingLeft: 16,
    borderWidth: 1,
    borderColor: '#E7D7A4',
    flexDirection: 'row',
    gap: 12,
    alignItems: 'center',
    overflow: 'hidden',
  },
  noticeRail: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    width: 3,
    backgroundColor: colors.honeyStrong,
  },
  noticeIcon: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFF6DE',
  },
  noticeTitle: {
    color: colors.navy,
    fontSize: 15,
    lineHeight: 20,
  },
  noticeBody: {
    fontFamily: typography.fonts.regular,
    fontSize: 13,
    lineHeight: 18,
    color: colors.textSecondary,
  },
  billingCardDanger: {
    backgroundColor: colors.errorLight,
    borderColor: 'rgba(220, 53, 69, 0.35)',
    borderWidth: 1.5,
    borderRadius: radii.lg,
    padding: spacing.md,
    minHeight: 88,
  },
  billingTitle: {
    color: colors.navy,
    fontSize: 15,
    lineHeight: 20,
  },
  billingText: {
    color: colors.navy,
    opacity: 0.78,
  },
  billingIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  billingEyebrow: {
    fontFamily: typography.fonts.bold,
    fontSize: 10,
    letterSpacing: 0.7,
    textTransform: 'uppercase',
    color: colors.honeyStrong,
  },
  billingCta: {
    marginTop: 2,
    fontFamily: typography.fonts.semibold,
    fontSize: 13,
    color: colors.navy,
  },
  body: {
    flex: 1,
    minWidth: 0,
    gap: 4,
  },
  title: {
    fontFamily: typography.fonts.medium,
    fontSize: 15,
    color: colors.text,
  },
  titleUnread: {
    fontFamily: typography.fonts.semibold,
  },
  text: {
    fontFamily: typography.fonts.regular,
    fontSize: 13,
    color: colors.textSecondary,
    lineHeight: 18,
  },
});
