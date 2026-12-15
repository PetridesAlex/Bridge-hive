import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { LinearGradient } from 'expo-linear-gradient';
import React, { useEffect } from 'react';
import { Modal, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSpring,
  withTiming,
} from 'react-native-reanimated';

import { Button } from '@/components/ui/Button';
import { colors, radii, shadows, spacing, typography } from '@/constants/theme';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { layout } from '@/hooks/useLayout';

type Props = {
  visible: boolean;
  title: string;
  body: string;
  scheduleLabel: string;
  closeLabel: string;
  calendarLabel?: string;
  onSchedule: () => void;
  onClose: () => void;
  onCalendar?: () => void;
};

export function ShiftAcceptedPopup({
  visible,
  title,
  body,
  scheduleLabel,
  closeLabel,
  calendarLabel,
  onSchedule,
  onClose,
  onCalendar,
}: Props) {
  const reduced = useReducedMotion();
  const card = useSharedValue(reduced ? 1 : 0);
  const mark = useSharedValue(reduced ? 1 : 0);
  const ring = useSharedValue(reduced ? 1 : 0);

  useEffect(() => {
    if (!visible) return;
    if (Platform.OS !== 'web') {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    }
    if (reduced) {
      card.value = 1;
      mark.value = 1;
      ring.value = 1;
      return;
    }
    card.value = 0;
    mark.value = 0;
    ring.value = 0;
    card.value = withSpring(1, { damping: 16, stiffness: 190, mass: 0.72 });
    mark.value = withDelay(90, withSpring(1, { damping: 10, stiffness: 240, mass: 0.55 }));
    ring.value = withDelay(
      140,
      withTiming(1, { duration: 780, easing: Easing.out(Easing.cubic) }),
    );
  }, [card, mark, reduced, ring, visible]);

  const cardStyle = useAnimatedStyle(() => ({
    opacity: card.value,
    transform: [
      { translateY: interpolate(card.value, [0, 1], [32, 0]) },
      { scale: interpolate(card.value, [0, 1], [0.92, 1]) },
    ],
  }));

  const markStyle = useAnimatedStyle(() => ({
    transform: [{ scale: interpolate(mark.value, [0, 1], [0.35, 1]) }],
  }));

  const ringStyle = useAnimatedStyle(() => ({
    opacity: interpolate(ring.value, [0, 0.2, 1], [0, 0.7, 0]),
    transform: [{ scale: interpolate(ring.value, [0, 1], [0.8, 1.85]) }],
  }));

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <Pressable style={styles.overlay} onPress={onClose} accessibilityRole="button">
        <Pressable
          style={styles.hit}
          onPress={(event) => event.stopPropagation()}
          accessibilityViewIsModal
          accessibilityRole="alert"
        >
          <Animated.View style={[styles.card, cardStyle]}>
            <LinearGradient
              colors={[colors.navy, '#0C3E56', colors.tealStrong]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.hero}
            >
              <View style={styles.markStage}>
                <Animated.View style={[styles.ring, ringStyle]} />
                <Animated.View style={[styles.mark, markStyle]}>
                  <Ionicons name="checkmark" size={34} color={colors.navy} />
                </Animated.View>
              </View>
            </LinearGradient>

            <View style={styles.copy}>
              <Text style={styles.kicker}>Bridge Hive</Text>
              <Text style={styles.title}>{title}</Text>
              <View style={styles.rule} />
              <Text style={styles.body}>{body}</Text>
            </View>

            <View style={styles.actions}>
              <Button label={scheduleLabel} onPress={onSchedule} />
              {calendarLabel && onCalendar ? (
                <Button label={calendarLabel} variant="secondary" onPress={onCalendar} />
              ) : null}
              <Button label={closeLabel} variant="ghost" onPress={onClose} />
            </View>
          </Animated.View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(7, 29, 48, 0.62)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: spacing.xl,
  },
  hit: {
    width: '100%',
    maxWidth: layout.sheetMaxWidth,
  },
  card: {
    width: '100%',
    backgroundColor: colors.card,
    borderRadius: 28,
    overflow: 'hidden',
    ...shadows.md,
  },
  hero: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: spacing.xxl,
    paddingBottom: spacing.xl,
  },
  markStage: {
    width: 92,
    height: 92,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ring: {
    position: 'absolute',
    width: 78,
    height: 78,
    borderRadius: 39,
    borderWidth: 2,
    borderColor: 'rgba(255, 255, 255, 0.9)',
  },
  mark: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  copy: {
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.lg,
    gap: 8,
  },
  kicker: {
    fontFamily: typography.fonts.bold,
    fontSize: 11,
    letterSpacing: 1.4,
    textTransform: 'uppercase',
    color: colors.tealStrong,
  },
  title: {
    fontFamily: typography.fonts.displayExtra,
    fontSize: 28,
    lineHeight: 34,
    letterSpacing: -0.6,
    color: colors.navy,
  },
  rule: {
    width: 42,
    height: 3,
    borderRadius: radii.full,
    backgroundColor: colors.yellow,
    marginTop: 2,
  },
  body: {
    fontFamily: typography.fonts.regular,
    fontSize: 16,
    lineHeight: 23,
    color: colors.textSecondary,
    marginTop: 4,
  },
  actions: {
    padding: spacing.xl,
    paddingTop: spacing.lg,
    gap: spacing.sm,
  },
});
