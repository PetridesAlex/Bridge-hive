import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import * as Linking from 'expo-linking';
import { router, type Href } from 'expo-router';
import React, { useEffect, useMemo, useState } from 'react';
import {
  Clipboard,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  useWindowDimensions,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, {
  Easing,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';

import { BridgeHiveMark } from '@/components/brand/BridgeHiveMark';
import { AppScreen } from '@/components/ui/AppScreen';
import { ScreenHeader } from '@/components/ui/ScreenHeader';
import { colors, radii, spacing, touchTarget, typography } from '@/constants/theme';
import { isSandboxPaymentsBuild } from '@/constants/stripe';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { useTranslation } from '@/i18n/locale-provider';
import { resolveGuideDestination, type GuideDestination } from '@/lib/guide/actions';
import {
  billingStatusKind,
  billingStatusMessageKey,
  guideCommissionInterpolation,
  type GuideBillingKind,
} from '@/lib/guide/billing-copy';
import {
  askGuide,
  getGuideSessionSnapshot,
  greetingMessage,
  moveGuideStep,
  openGuideTopic,
  restartGuide,
  showGuideBlocked,
  subscribeGuideSession,
  syncGuideSessionUser,
  type GuideMessage,
} from '@/lib/guide/session';
import {
  buildGuideSupportMailto,
  GUIDE_SUPPORT_EMAIL,
  guideMailOutcome,
} from '@/lib/guide/support-mail';
import {
  getGuideTopic,
  GUIDE_SUGGESTIONS,
  type GuideActionId,
  type GuideTopicId,
} from '@/lib/guide/topics';
import { getMyBillingRestrictionSummary } from '@/lib/invoices';
import { useAuth } from '@/providers/AuthProvider';

const FACTS = guideCommissionInterpolation();

function nudge() {
  if (Platform.OS === 'web') return;
  void Haptics.selectionAsync().catch(() => undefined);
}

function RevealText({
  text,
  style,
}: {
  text: string;
  style: React.ComponentProps<typeof Text>['style'];
}) {
  const reduced = useReducedMotion();
  const [count, setCount] = useState(reduced ? text.length : 0);

  useEffect(() => {
    if (reduced) {
      setCount(text.length);
      return;
    }
    setCount(0);
    let shown = 0;
    const step = Math.max(1, Math.round(text.length / 42));
    const timer = setInterval(() => {
      shown = Math.min(text.length, shown + step);
      setCount(shown);
      if (shown >= text.length) clearInterval(timer);
    }, 18);
    return () => clearInterval(timer);
  }, [reduced, text]);

  return (
    <Text style={style} maxFontSizeMultiplier={1.6} accessibilityLabel={text}>
      {text.slice(0, count)}
    </Text>
  );
}

function GuidePanelTitle({ label, reduced }: { label: string; reduced: boolean }) {
  const progress = useSharedValue(reduced ? 1 : 0);

  useEffect(() => {
    progress.value = withTiming(1, { duration: reduced ? 0 : 460 });
  }, [progress, reduced]);

  const titleStyle = useAnimatedStyle(() => ({
    opacity: 0.35 + progress.value * 0.65,
    transform: [{ translateY: (1 - progress.value) * 5 }],
  }));
  const ruleStyle = useAnimatedStyle(() => ({
    opacity: progress.value,
    transform: [{ scaleX: progress.value }],
  }));

  return (
    <View style={styles.panelTitleWrap}>
      <Animated.Text
        style={[styles.panelTitle, titleStyle]}
        numberOfLines={1}
        maxFontSizeMultiplier={1.2}
      >
        {label}
      </Animated.Text>
      <Animated.View style={[styles.panelTitleRule, ruleStyle]} />
    </View>
  );
}

function GuideSendButton({
  compact,
  label,
  onPress,
}: {
  compact: boolean;
  label: string;
  onPress: () => void;
}) {
  const reduced = useReducedMotion();
  const pulse = useSharedValue(0);

  useEffect(() => {
    if (reduced) {
      pulse.value = 0;
      return;
    }
    pulse.value = withRepeat(
      withTiming(1, { duration: 1400, easing: Easing.inOut(Easing.quad) }),
      -1,
      true,
    );
  }, [pulse, reduced]);

  const ringStyle = useAnimatedStyle(() => ({
    opacity: reduced ? 0 : 0.55 - pulse.value * 0.4,
    transform: [{ scale: reduced ? 1 : 1 + pulse.value * 0.12 }],
  }));

  const arrowStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: reduced ? 0 : interpolate(pulse.value, [0, 1], [1, -2]) }],
  }));

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [
        styles.send,
        compact && styles.sendPanel,
        pressed && styles.sendPressed,
      ]}
    >
      <Animated.View pointerEvents="none" style={[styles.sendRing, ringStyle]} />
      <Animated.View style={arrowStyle}>
        <Ionicons name="arrow-up" size={compact ? 16 : 18} color={colors.white} />
      </Animated.View>
    </Pressable>
  );
}

export function GuideScreen({
  variant = 'page',
  onClose,
}: {
  variant?: 'page' | 'panel';
  onClose?: () => void;
} = {}) {
  const { t } = useTranslation();
  const reduced = useReducedMotion();
  const insets = useSafeAreaInsets();
  const { session, canAccessWorkerShell } = useAuth();
  const userId = session?.user?.id ?? null;
  const snapshot = React.useSyncExternalStore(
    subscribeGuideSession,
    getGuideSessionSnapshot,
    getGuideSessionSnapshot,
  );
  const [draft, setDraft] = useState('');
  const [billingKind, setBillingKind] = useState<GuideBillingKind | null>(null);
  const [mailFallback, setMailFallback] = useState(false);
  const [copied, setCopied] = useState(false);
  const listRef = React.useRef<FlatList<GuideMessage>>(null);

  useEffect(() => {
    syncGuideSessionUser(userId);
  }, [userId]);

  const messages = useMemo(
    () => (snapshot.userId === userId ? snapshot.messages : [greetingMessage()]),
    [snapshot, userId],
  );

  const needsBilling = messages.some(
    (message) =>
      message.role === 'assistant' &&
      message.kind === 'topic' &&
      (message.topicId === 'payments' || message.topicId === 'overdue-access'),
  );

  useEffect(() => {
    if (!needsBilling) return;
    if (!userId) {
      setBillingKind('signed-out');
      return;
    }
    let cancelled = false;
    setBillingKind(null);
    void getMyBillingRestrictionSummary().then((result) => {
      if (cancelled) return;
      setBillingKind(
        billingStatusKind({
          signedIn: true,
          error: result.error,
          summary: result.data,
        }),
      );
    });
    return () => {
      cancelled = true;
    };
  }, [needsBilling, userId]);

  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      listRef.current?.scrollToEnd({ animated: !reduced });
    });
    return () => cancelAnimationFrame(frame);
  }, [messages, billingKind, mailFallback, reduced]);

  const last = messages[messages.length - 1];
  const showSuggestions =
    !last || last.kind === 'greeting' || last.kind === 'fallback' || last.kind === 'blocked';

  const onAsk = (text: string) => {
    const result = askGuide(text);
    if (result === 'ignored') return;
    setDraft('');
    if (!reduced) nudge();
  };

  const onTopic = (topicId: GuideTopicId, label: string) => {
    openGuideTopic(topicId, label);
    if (!reduced) nudge();
  };

  const onAction = async (id: GuideActionId) => {
    const destination: GuideDestination = resolveGuideDestination(id, {
      canAccessShell: canAccessWorkerShell,
    });
    if (destination.type === 'blocked') {
      showGuideBlocked();
      return;
    }
    if (destination.type === 'mailto') {
      await openSupportMail();
      return;
    }
    const href = destination.href as Href;
    onClose?.();
    if (typeof href === 'string' && (href.startsWith('/(tabs)') || href.startsWith('/shifts'))) {
      router.dismissTo(href);
      return;
    }
    router.push(href);
  };

  const openSupportMail = async () => {
    const mailto = buildGuideSupportMailto();
    let canOpen = false;
    try {
      canOpen = await Linking.canOpenURL(mailto);
    } catch {
      canOpen = false;
    }
    const outcome = guideMailOutcome(canOpen);
    if (outcome === 'copy-fallback') {
      setMailFallback(true);
      return;
    }
    try {
      await Linking.openURL(mailto);
    } catch {
      setMailFallback(true);
    }
  };

  const copyEmail = () => {
    Clipboard.setString(GUIDE_SUPPORT_EMAIL);
    setCopied(true);
  };

  const compact = variant === 'panel';
  const { width: windowWidth } = useWindowDimensions();
  const stackTopics = windowWidth < 390;

  const suggestionChips = GUIDE_SUGGESTIONS.map((chip) => (
    <Pressable
      key={chip.id}
      onPress={() => onTopic(chip.topicId, t(chip.labelKey))}
      accessibilityRole="button"
      accessibilityLabel={t(chip.labelKey)}
      style={({ pressed }) => [
        styles.chip,
        compact && styles.chipPanel,
        compact && stackTopics && styles.chipStacked,
        pressed && styles.chipPressed,
      ]}
    >
      <Text style={[styles.chipLabel, compact && styles.chipLabelPanel]} maxFontSizeMultiplier={1.4}>
        {t(chip.labelKey)}
      </Text>
    </Pressable>
  ));

  const transcript = (
    <FlatList
      ref={listRef}
      style={[styles.list, compact && styles.listPanel]}
      data={messages}
      keyExtractor={(item) => item.id}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      contentContainerStyle={[styles.listContent, compact && styles.listContentPanel]}
      onContentSizeChange={() => {
        listRef.current?.scrollToEnd({ animated: !reduced });
      }}
      extraData={{ billingKind, mailFallback, copied }}
      renderItem={({ item }) => (
        <GuideBubble
          message={item}
          billingKind={billingKind}
          mailFallback={mailFallback}
          copied={copied}
          onTopic={onTopic}
          onAction={(id) => void onAction(id)}
          onCopy={copyEmail}
        />
      )}
    />
  );

  const suggestions = showSuggestions ? (
    compact ? (
      <View style={styles.topicBlock}>
        <Text style={styles.topicLabel} maxFontSizeMultiplier={1.2}>
          {t('guide.chooseTopic')}
        </Text>
        <View style={styles.chipsPanel}>{suggestionChips}</View>
      </View>
    ) : (
      <View style={styles.chips}>{suggestionChips}</View>
    )
  ) : null;

  const composer = (
    <View
      style={[
        styles.composer,
        compact ? styles.composerPanel : { paddingBottom: Math.max(insets.bottom, spacing.sm) },
      ]}
    >
      <TextInput
        value={draft}
        onChangeText={setDraft}
        placeholder={t('guide.composerPlaceholder')}
        placeholderTextColor={colors.textMuted}
        style={[styles.input, compact && styles.inputPanel]}
        multiline
        maxFontSizeMultiplier={1.6}
        accessibilityLabel={t('guide.composerPlaceholder')}
        returnKeyType="send"
        onSubmitEditing={() => onAsk(draft)}
      />
      <GuideSendButton
        compact={compact}
        label={t('guide.send')}
        onPress={() => onAsk(draft)}
      />
    </View>
  );

  if (compact) {
    return (
      <View style={styles.panelBody}>
        <View style={styles.panelHeader}>
          <GuidePanelTitle label={t('guide.title')} reduced={reduced} />
          <Pressable
            onPress={() => {
              nudge();
              restartGuide();
            }}
            accessibilityRole="button"
            accessibilityLabel={t('guide.startAgain')}
            hitSlop={6}
            style={styles.panelIcon}
          >
            <Ionicons name="refresh" size={15} color={colors.white} />
          </Pressable>
          <Pressable
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel={t('common.close')}
            hitSlop={6}
            style={styles.panelIcon}
          >
            <Ionicons name="close" size={16} color={colors.white} />
          </Pressable>
        </View>
        <View style={styles.panelStage}>{transcript}</View>
        {suggestions}
        {composer}
      </View>
    );
  }

  return (
    <AppScreen scroll={false} edges={['top']} padded contentKind="detail" disableEnter>
      <KeyboardAvoidingView
        style={styles.fill}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScreenHeader
          title={t('guide.title')}
          eyebrow={t('guide.eyebrow')}
          subtitle={t('guide.automated')}
          plate
          showBack
          backFallback="/(tabs)"
          titleSize="detail"
          right={
            <Pressable
              onPress={() => {
                nudge();
                restartGuide();
              }}
              accessibilityRole="button"
              accessibilityLabel={t('guide.startAgain')}
              hitSlop={6}
              style={({ pressed }) => [styles.restart, pressed && styles.restartPressed]}
            >
              <View style={styles.restartMark}>
                <Ionicons name="refresh" size={11} color={colors.white} />
              </View>
              <Text style={styles.restartLabel} numberOfLines={1} maxFontSizeMultiplier={1.2}>
                {t('guide.startAgain')}
              </Text>
            </Pressable>
          }
        />

        {transcript}
        {suggestions}
        {composer}
      </KeyboardAvoidingView>
    </AppScreen>
  );
}

function StepPager({
  index,
  total,
  countLabel,
  previousLabel,
  nextLabel,
  onPrevious,
  onNext,
}: {
  index: number;
  total: number;
  countLabel: string;
  previousLabel: string;
  nextLabel: string;
  onPrevious: () => void;
  onNext: () => void;
}) {
  const reduced = useReducedMotion();
  const progress = useSharedValue((index + 1) / total);
  const atStart = index === 0;
  const atEnd = index >= total - 1;

  useEffect(() => {
    progress.value = withTiming((index + 1) / total, { duration: reduced ? 0 : 280 });
  }, [index, progress, reduced, total]);

  const fillStyle = useAnimatedStyle(() => ({
    transform: [{ scaleX: progress.value }],
  }));

  return (
    <View style={styles.stepPager}>
      <Text style={styles.stepCount} maxFontSizeMultiplier={1.3}>
        {countLabel}
      </Text>
      <View style={styles.stepTrack}>
        <Animated.View style={[styles.stepFill, fillStyle]} />
      </View>
      <View style={styles.stepActions}>
        <Pressable
          onPress={onPrevious}
          disabled={atStart}
          accessibilityRole="button"
          accessibilityLabel={previousLabel}
          accessibilityState={{ disabled: atStart }}
          style={({ pressed }) => [
            styles.stepButton,
            styles.stepButtonQuiet,
            atStart && styles.stepDisabled,
            pressed && !atStart && styles.pressed,
          ]}
        >
          <Ionicons name="chevron-back" size={14} color={colors.navy} />
          <Text style={styles.stepButtonLabel}>{previousLabel}</Text>
        </Pressable>
        <Pressable
          onPress={onNext}
          disabled={atEnd}
          accessibilityRole="button"
          accessibilityLabel={nextLabel}
          accessibilityState={{ disabled: atEnd }}
          style={({ pressed }) => [
            styles.stepButton,
            styles.stepButtonNext,
            atEnd && styles.stepDisabled,
            pressed && !atEnd && styles.pressed,
          ]}
        >
          <Text style={styles.stepButtonNextLabel}>{nextLabel}</Text>
          <Ionicons name="chevron-forward" size={14} color={colors.white} />
        </Pressable>
      </View>
    </View>
  );
}

function GuideBubble({
  message,
  billingKind,
  mailFallback,
  copied,
  onTopic,
  onAction,
  onCopy,
}: {
  message: GuideMessage;
  billingKind: GuideBillingKind | null;
  mailFallback: boolean;
  copied: boolean;
  onTopic: (topicId: GuideTopicId, label: string) => void;
  onAction: (id: GuideActionId) => void;
  onCopy: () => void;
}) {
  const { t } = useTranslation();

  if (message.role === 'user') {
    return (
      <View style={styles.userRow}>
        <View style={styles.userBubble}>
          <Text style={styles.userText} maxFontSizeMultiplier={1.8}>
            {message.text}
          </Text>
        </View>
      </View>
    );
  }

  const body = assistantBody(message, t);
  const topic =
    message.kind === 'topic' ? getGuideTopic(message.topicId) : null;
  const stepCount = topic?.stepKeys.length ?? 0;
  const showMoney =
    message.kind === 'topic' &&
    (message.topicId === 'payments' || message.topicId === 'overdue-access') &&
    message.stepIndex === 0;

  return (
    <View style={styles.assistantRow} accessibilityRole="text">
      <View style={styles.avatar} accessibilityElementsHidden importantForAccessibility="no">
        <BridgeHiveMark size={34} />
      </View>
      <View style={styles.assistantCard}>
        {message.kind === 'greeting' ? <View style={styles.honey} /> : null}
        {message.kind === 'greeting' ? (
          <RevealText text={body} style={styles.greetingText} />
        ) : (
          <Text style={styles.assistantText} maxFontSizeMultiplier={1.6}>
            {body}
          </Text>
        )}

        {showMoney ? (
          <MoneyNote kind={billingKind} sandbox={isSandboxPaymentsBuild()} />
        ) : null}

        {topic && stepCount > 1 && message.kind === 'topic' ? (
          <StepPager
            index={message.stepIndex}
            total={stepCount}
            countLabel={t('guide.stepOf', { current: message.stepIndex + 1, total: stepCount })}
            previousLabel={t('guide.previous')}
            nextLabel={t('guide.next')}
            onPrevious={() => moveGuideStep(message.id, -1)}
            onNext={() => moveGuideStep(message.id, 1)}
          />
        ) : null}

        {topic && message.kind === 'topic' ? (
          <View style={styles.actionStack}>
            {topic.actions.map((id) => {
              const quiet = id === 'email-support';
              return (
                <Pressable
                  key={id}
                  onPress={() => onAction(id)}
                  accessibilityRole="button"
                  accessibilityLabel={t(actionLabelKey(id))}
                  hitSlop={6}
                  style={({ pressed }) => [
                    styles.action,
                    quiet && styles.actionQuiet,
                    pressed && styles.pressed,
                  ]}
                >
                  <Text
                    style={[styles.actionLabel, quiet && styles.actionLabelQuiet]}
                    maxFontSizeMultiplier={1.4}
                  >
                    {t(actionLabelKey(id))}
                  </Text>
                  <Ionicons
                    name="arrow-forward"
                    size={13}
                    color={quiet ? colors.navy : colors.white}
                  />
                </Pressable>
              );
            })}
          </View>
        ) : null}

        {mailFallback && message.kind === 'topic' && topic?.actions.includes('email-support') ? (
          <View style={styles.mailBox}>
            <Text style={styles.mailHint} selectable>
              {t('guide.mailUnavailable')}
            </Text>
            <Text style={styles.mailAddress} selectable>
              {GUIDE_SUPPORT_EMAIL}
            </Text>
            <Pressable
              onPress={onCopy}
              accessibilityRole="button"
              accessibilityLabel={t('guide.copyEmail')}
              style={styles.action}
            >
              <Text style={styles.actionLabel}>{copied ? t('guide.emailCopied') : t('guide.copyEmail')}</Text>
            </Pressable>
          </View>
        ) : null}

        {topic && topic.related.length > 0 && message.kind === 'topic' ? (
          <View style={styles.related}>
            <Text style={styles.relatedLabel}>{t('guide.related')}</Text>
            <View style={styles.chips}>
              {topic.related.map((id) => (
                <Pressable
                  key={id}
                  onPress={() => onTopic(id, t(getGuideTopic(id).titleKey))}
                  accessibilityRole="button"
                  accessibilityLabel={t(getGuideTopic(id).titleKey)}
                  style={styles.chip}
                >
                  <Text style={styles.chipLabel} maxFontSizeMultiplier={1.4}>
                    {t(getGuideTopic(id).titleKey)}
                  </Text>
                </Pressable>
              ))}
            </View>
          </View>
        ) : null}
      </View>
    </View>
  );
}

function MoneyNote({
  kind,
  sandbox,
}: {
  kind: GuideBillingKind | null;
  sandbox: boolean;
}) {
  const { t } = useTranslation();
  return (
    <View style={styles.money}>
      <Text style={styles.moneyKicker}>{t('guide.policyLabel')}</Text>
      <Text style={styles.moneyBody} maxFontSizeMultiplier={1.5}>
        {t('guide.billingGeneral', FACTS)}
      </Text>
      <Text style={styles.moneyBody} maxFontSizeMultiplier={1.5}>
        {t('guide.billingDeadline', FACTS)}
      </Text>
      <Text style={styles.moneyBody} maxFontSizeMultiplier={1.5}>
        {t('guide.walletsNote')}
      </Text>
      {sandbox ? (
        <Text style={styles.moneyBody} maxFontSizeMultiplier={1.5}>
          {t('guide.sandboxNote')}
        </Text>
      ) : null}
      <Text style={styles.moneyBody} maxFontSizeMultiplier={1.5}>
        {t('guide.settlementNote')} {t('guide.remindersNote')}
      </Text>
      <Text style={styles.statusLabel}>{t('guide.accountStatus')}</Text>
      <Text style={styles.statusBody} accessibilityLiveRegion="polite" maxFontSizeMultiplier={1.8}>
        {kind ? t(billingStatusMessageKey(kind)) : t('common.loading')}
      </Text>
    </View>
  );
}

function assistantBody(
  message: Extract<GuideMessage, { role: 'assistant' }>,
  t: (key: string, options?: Record<string, unknown>) => string,
): string {
  if (message.kind === 'greeting') return t('guide.greeting');
  if (message.kind === 'fallback') return t('guide.fallback');
  if (message.kind === 'blocked') return t('guide.blockedMarketplace');
  const topic = getGuideTopic(message.topicId);
  const stepKey = topic.stepKeys[message.stepIndex] ?? topic.stepKeys[0];
  if (message.stepIndex === 0) {
    return `${t(topic.introKey, FACTS)}\n\n${t(stepKey, FACTS)}`;
  }
  return t(stepKey, FACTS);
}

function actionLabelKey(id: GuideActionId): string {
  return resolveGuideDestination(id, { canAccessShell: true }).type === 'mailto'
    ? 'guide.actions.emailSupport'
    : labelKeyFor(id);
}

function labelKeyFor(id: GuideActionId): string {
  const map: Record<GuideActionId, string> = {
    'browse-shifts': 'guide.actions.browseShifts',
    'open-home': 'guide.actions.openHome',
    'open-calendar': 'guide.actions.openCalendar',
    'open-my-shifts': 'guide.actions.openMyShifts',
    'open-earnings': 'guide.actions.openEarnings',
    'open-invoices': 'guide.actions.openInvoices',
    'open-messages': 'guide.actions.openMessages',
    'open-notifications': 'guide.actions.openNotifications',
    'open-preferences': 'guide.actions.openPreferences',
    'open-documents': 'guide.actions.openDocuments',
    'open-payout': 'guide.actions.openPayout',
    'open-personal': 'guide.actions.openPersonal',
    'open-pending': 'guide.actions.openPending',
    'open-support': 'guide.actions.openSupport',
    'open-privacy': 'guide.actions.openPrivacy',
    'open-delete': 'guide.actions.openDelete',
    'open-app-info': 'guide.actions.openAppInfo',
    'open-profile': 'guide.actions.openProfile',
    'email-support': 'guide.actions.emailSupport',
  };
  return map[id];
}

const styles = StyleSheet.create({
  fill: { flex: 1, minHeight: 0 },
  panelBody: {
    flex: 1,
    height: '100%',
    width: '100%',
    minWidth: 0,
    minHeight: 0,
    overflow: 'hidden',
  },
  panelHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    paddingTop: 12,
    paddingBottom: 12,
    backgroundColor: colors.navy,
  },
  panelTitleWrap: {
    flex: 1,
    minWidth: 0,
    justifyContent: 'center',
  },
  panelTitle: {
    fontFamily: typography.fonts.display,
    fontSize: 18,
    letterSpacing: -0.3,
    color: colors.white,
  },
  panelTitleRule: {
    width: 36,
    height: 2,
    marginTop: 4,
    borderRadius: 1,
    backgroundColor: colors.yellow,
    transformOrigin: 'left center',
  },
  panelIcon: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
  },
  panelStage: {
    flex: 1,
    minHeight: 0,
    marginHorizontal: 10,
    overflow: 'hidden',
    borderRadius: 16,
    backgroundColor: '#D5E4F2',
    borderWidth: 1,
    borderColor: '#D5DEE6',
  },
  listPanel: {
    flex: 1,
    flexGrow: 1,
    flexShrink: 1,
    width: '100%',
    maxWidth: '100%',
    minHeight: 0,
    borderRadius: 0,
    borderWidth: 0,
    backgroundColor: '#D5E4F2',
  },
  listContentPanel: {
    paddingTop: spacing.sm,
    paddingBottom: spacing.sm,
    gap: spacing.xs,
  },
  list: {
    flex: 1,
    minHeight: 0,
    backgroundColor: '#E7EEF5',
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#D5DEE6',
  },
  listContent: {
    paddingTop: spacing.md,
    paddingBottom: spacing.lg,
    paddingHorizontal: spacing.sm,
    gap: spacing.sm,
  },
  restart: {
    minHeight: 32,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingLeft: 5,
    paddingRight: 12,
    borderRadius: radii.full,
    backgroundColor: 'rgba(255, 255, 255, 0.92)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(11, 42, 67, 0.12)',
    shadowColor: '#0B2A43',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.08,
    shadowRadius: 10,
    elevation: 2,
  },
  restartPressed: {
    backgroundColor: 'rgba(11, 42, 67, 0.06)',
    transform: [{ scale: 0.98 }],
  },
  restartMark: {
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.navy,
  },
  restartLabel: {
    fontFamily: typography.fonts.displaySemibold,
    fontSize: 12,
    letterSpacing: 0.15,
    color: colors.navy,
  },
  assistantRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
  },
  avatar: {
    width: 36,
    height: 36,
    marginTop: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  assistantCard: {
    flex: 1,
    backgroundColor: colors.card,
    borderRadius: 22,
    paddingHorizontal: spacing.md,
    paddingVertical: 14,
    gap: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(11, 42, 67, 0.08)',
    shadowColor: '#0B2A43',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.06,
    shadowRadius: 16,
    elevation: 2,
  },
  honey: {
    width: 28,
    height: 3,
    borderRadius: 2,
    backgroundColor: colors.yellow,
  },
  assistantText: {
    fontFamily: typography.fonts.regular,
    fontSize: typography.size.md,
    lineHeight: 22,
    color: colors.text,
  },
  greetingText: {
    fontFamily: typography.fonts.regular,
    fontSize: 15,
    lineHeight: 24,
    letterSpacing: 0,
    color: colors.navy,
  },
  userRow: {
    alignItems: 'flex-end',
  },
  userBubble: {
    maxWidth: '82%',
    backgroundColor: colors.navy,
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    borderBottomLeftRadius: 18,
    borderBottomRightRadius: 6,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  userText: {
    fontFamily: typography.fonts.medium,
    fontSize: typography.size.md,
    lineHeight: 22,
    color: colors.white,
  },
  money: {
    gap: 8,
    marginTop: 2,
    padding: 12,
    borderRadius: 16,
    backgroundColor: 'rgba(11, 42, 67, 0.035)',
  },
  moneyKicker: {
    fontFamily: typography.fonts.displaySemibold,
    fontSize: 12,
    letterSpacing: 0.4,
    color: colors.navy,
  },
  moneyBody: {
    fontFamily: typography.fonts.medium,
    fontSize: 13,
    lineHeight: 18,
    color: colors.navy,
  },
  statusLabel: {
    marginTop: spacing.xs,
    fontFamily: typography.fonts.semibold,
    fontSize: typography.size.sm,
    color: colors.tealStrong,
  },
  statusBody: {
    fontFamily: typography.fonts.medium,
    fontSize: typography.size.sm,
    lineHeight: 20,
    color: colors.navy,
  },
  stepPager: {
    gap: 8,
    marginTop: 2,
    padding: 10,
    borderRadius: 16,
    backgroundColor: '#F4F7FA',
    borderWidth: 1,
    borderColor: 'rgba(11, 42, 67, 0.1)',
  },
  stepTrack: {
    height: 4,
    borderRadius: 2,
    overflow: 'hidden',
    backgroundColor: 'rgba(11, 42, 67, 0.1)',
  },
  stepFill: {
    height: 4,
    width: '100%',
    borderRadius: 2,
    backgroundColor: colors.navy,
    transformOrigin: 'left center',
  },
  stepActions: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  stepButton: {
    minHeight: 36,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    paddingHorizontal: 12,
    borderRadius: radii.full,
  },
  stepButtonQuiet: {
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: 'rgba(11, 42, 67, 0.22)',
  },
  stepButtonNext: {
    backgroundColor: colors.navy,
  },
  stepDisabled: { opacity: 0.35 },
  stepButtonLabel: {
    fontFamily: typography.fonts.semibold,
    fontSize: 13,
    color: colors.navy,
  },
  stepButtonNextLabel: {
    fontFamily: typography.fonts.semibold,
    fontSize: 13,
    color: colors.white,
  },
  stepCount: {
    fontFamily: typography.fonts.displaySemibold,
    fontSize: 12,
    letterSpacing: 0.3,
    color: colors.navy,
  },
  actionStack: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 2,
  },
  action: {
    minHeight: 36,
    borderRadius: radii.full,
    backgroundColor: colors.navy,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 7,
  },
  actionQuiet: {
    backgroundColor: 'transparent',
    borderWidth: 1,
    borderColor: 'rgba(11, 42, 67, 0.22)',
  },
  actionLabel: {
    fontFamily: typography.fonts.semibold,
    fontSize: 13,
    letterSpacing: 0.1,
    color: colors.white,
    textAlign: 'center',
  },
  actionLabelQuiet: {
    color: colors.navy,
  },
  related: { gap: spacing.xs },
  relatedLabel: {
    fontFamily: typography.fonts.semibold,
    fontSize: typography.size.xs,
    color: colors.textSecondary,
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: spacing.sm,
    padding: 10,
    borderRadius: 18,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: '#D5DEE6',
  },
  topicBlock: {
    gap: 8,
    marginTop: 10,
    marginHorizontal: 10,
    paddingHorizontal: 10,
    paddingVertical: 10,
    borderRadius: 16,
    backgroundColor: '#F8F4E8',
    borderWidth: 1,
    borderColor: 'rgba(224, 170, 24, 0.45)',
    alignSelf: 'stretch',
  },
  topicLabel: {
    fontFamily: typography.fonts.displaySemibold,
    fontSize: 11,
    letterSpacing: 0.6,
    color: colors.navy,
  },
  chipsPanel: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    width: '100%',
    maxWidth: '100%',
    gap: 8,
  },
  chip: {
    flexGrow: 1,
    flexBasis: '46%',
    minHeight: 48,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 14,
    backgroundColor: colors.white,
    borderWidth: 1.5,
    borderColor: 'rgba(11, 42, 67, 0.28)',
    shadowColor: '#0B2A43',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 6,
    elevation: 1,
  },
  chipPanel: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: '46%',
    maxWidth: '100%',
    minHeight: 36,
    paddingVertical: 8,
    backgroundColor: colors.white,
    borderColor: 'rgba(11, 42, 67, 0.16)',
  },
  chipStacked: {
    flexBasis: '100%',
  },
  chipPressed: {
    backgroundColor: 'rgba(11, 42, 67, 0.06)',
    borderColor: colors.navy,
    transform: [{ scale: 0.98 }],
  },
  chipLabelPanel: {
    fontSize: 12,
    lineHeight: 16,
  },
  chipLabel: {
    fontFamily: typography.fonts.semibold,
    fontSize: 13,
    lineHeight: 18,
    letterSpacing: 0,
    textAlign: 'center',
    color: colors.navy,
  },
  composer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: spacing.sm,
    paddingTop: spacing.xs,
  },
  composerPanel: {
    alignItems: 'center',
    marginTop: 8,
    paddingTop: 10,
    paddingBottom: 12,
    paddingHorizontal: 12,
    backgroundColor: colors.white,
    borderTopWidth: 1,
    borderTopColor: '#E4E9ED',
  },
  inputPanel: {
    minHeight: 44,
    maxHeight: 88,
    paddingVertical: 10,
    backgroundColor: '#F4F7FA',
    borderColor: '#D5DEE6',
    borderWidth: 1,
  },
  sendPanel: {
    width: 40,
    height: 40,
    backgroundColor: colors.navy,
  },
  input: {
    flex: 1,
    minHeight: touchTarget,
    maxHeight: 120,
    borderRadius: radii.lg,
    backgroundColor: colors.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(11, 42, 67, 0.16)',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    fontFamily: typography.fonts.regular,
    fontSize: typography.size.md,
    color: colors.text,
  },
  send: {
    width: touchTarget,
    height: touchTarget,
    borderRadius: radii.full,
    backgroundColor: colors.navy,
    borderWidth: 1,
    borderColor: '#1E4E73',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  sendRing: {
    position: 'absolute',
    top: 4,
    right: 4,
    bottom: 4,
    left: 4,
    borderRadius: radii.full,
    borderWidth: 1.5,
    borderColor: 'rgba(255, 255, 255, 0.55)',
  },
  sendPressed: {
    opacity: 0.88,
    transform: [{ scale: 0.96 }],
  },
  pressed: { opacity: 0.9 },
  mailBox: { gap: spacing.xs },
  mailHint: {
    fontFamily: typography.fonts.regular,
    fontSize: typography.size.sm,
    lineHeight: 20,
    color: colors.text,
  },
  mailAddress: {
    fontFamily: typography.fonts.semibold,
    fontSize: typography.size.sm,
    color: colors.navy,
  },
});
