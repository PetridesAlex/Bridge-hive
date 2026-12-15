import { Ionicons } from '@expo/vector-icons';
import React, { useEffect } from 'react';
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';

import { colors, motion, radii, spacing, typography } from '@/constants/theme';
import { useReducedMotion } from '@/hooks/useReducedMotion';

export type StatusTone = 'neutral' | 'info' | 'success' | 'warning' | 'danger' | 'accent';

type Props = {
  label: string;
  tone?: StatusTone;
  icon?: keyof typeof Ionicons.glyphMap;
  /** Soft live pulse — for marketplace “Open” and similar live states only. */
  pulse?: boolean;
  /** Strong honey pill with a live pulse. For payment confirmation in progress. */
  intense?: boolean;
  /** Solid fill using the tone foreground as background (stronger marketplace badges). */
  solid?: boolean;
  style?: StyleProp<ViewStyle>;
};

const TONE: Record<StatusTone, { fg: string; bg: string }> = {
  neutral: { fg: colors.textSecondary, bg: colors.surfaceSubdued },
  info: { fg: colors.info, bg: colors.infoLight },
  success: { fg: colors.success, bg: '#B7E4C7' },
  warning: { fg: colors.warning, bg: colors.warningLight },
  danger: { fg: colors.error, bg: '#F5C2BC' },
  accent: { fg: colors.tealStrong, bg: colors.tealSoft },
};

/**
 * Status meaning uses icon/label plus color — never color alone.
 */
export function StatusBadge({
  label,
  tone = 'neutral',
  icon,
  pulse = false,
  intense = false,
  solid = false,
  style,
}: Props) {
  const base = TONE[tone];
  const palette = intense
    ? { fg: colors.navy, bg: colors.yellow }
    : solid
      ? { fg: colors.white, bg: base.fg }
      : base;
  const reduced = useReducedMotion();
  const pulseProgress = useSharedValue(1);
  const glow = useSharedValue(0);

  useEffect(() => {
    if (!pulse || reduced || intense) {
      pulseProgress.value = 1;
    } else {
      pulseProgress.value = withRepeat(
        withTiming(0.35, {
          duration: motion.duration.slow * 6,
          easing: Easing.inOut(Easing.quad),
        }),
        -1,
        true,
      );
    }
    if (!intense || reduced) {
      glow.value = 0;
      return;
    }
    glow.value = withRepeat(
      withTiming(1, { duration: 900, easing: Easing.inOut(Easing.quad) }),
      -1,
      true,
    );
  }, [glow, intense, pulse, pulseProgress, reduced]);

  const dotStyle = useAnimatedStyle(() => ({
    opacity: pulse && !reduced && !intense ? pulseProgress.value : 1,
    transform: [
      { scale: pulse && !reduced && !intense ? 0.85 + pulseProgress.value * 0.15 : 1 },
    ],
  }));

  const pillStyle = useAnimatedStyle(() => ({
    transform: [{ scale: intense && !reduced ? 1 + glow.value * 0.04 : 1 }],
  }));

  const ringStyle = useAnimatedStyle(() => ({
    opacity: intense && !reduced ? 0.55 - glow.value * 0.35 : 0,
    transform: [{ scale: intense && !reduced ? 1 + glow.value * 0.16 : 1 }],
  }));

  const badge = (
    <Animated.View
      style={[
        styles.badge,
        { backgroundColor: palette.bg },
        intense && styles.intense,
        intense && pillStyle,
        style,
      ]}
      accessibilityRole="text"
      accessibilityLabel={label}
    >
      {intense ? (
        <Ionicons name={icon ?? 'time'} size={13} color={colors.navy} />
      ) : pulse ? (
        <Animated.View style={[styles.dot, { backgroundColor: palette.fg }, dotStyle]} />
      ) : icon ? (
        <Ionicons name={icon} size={12} color={palette.fg} />
      ) : null}
      <Text style={[styles.text, intense && styles.intenseText, { color: palette.fg }]}>
        {label}
      </Text>
    </Animated.View>
  );

  if (!intense) return badge;

  return (
    <View style={styles.liveWrap}>
      <Animated.View pointerEvents="none" style={[styles.ring, ringStyle]} />
      <View style={styles.whiteGap}>{badge}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  liveWrap: {
    alignSelf: 'flex-start',
    flexShrink: 0,
    position: 'relative',
    borderRadius: radii.full,
    margin: 2,
  },
  ring: {
    ...StyleSheet.absoluteFillObject,
    borderRadius: radii.full,
    borderWidth: 1.5,
    borderColor: colors.honeyStrong,
  },
  whiteGap: {
    margin: 4,
    padding: 3,
    borderRadius: radii.full,
    backgroundColor: colors.white,
  },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: spacing.sm,
    paddingVertical: 4,
    borderRadius: radii.full,
    alignSelf: 'flex-start',
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  intense: {
    borderWidth: 1,
    borderColor: colors.honeyStrong,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  intenseText: {
    fontFamily: typography.fonts.bold,
    fontSize: 13,
    lineHeight: 16,
    letterSpacing: 0.1,
  },
  text: {
    fontFamily: typography.fonts.semibold,
    fontSize: typography.size.xs,
    letterSpacing: 0.2,
  },
});
