import { router } from 'expo-router';
import React, { useEffect } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';

import { useTabBarScrollInset } from '@/components/navigation/AnimatedTabBar';
import { colors } from '@/constants/theme';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { useTranslation } from '@/i18n/locale-provider';

function RobotMark({ reduced }: { reduced: boolean }) {
  const float = useSharedValue(0);
  const blink = useSharedValue(1);

  useEffect(() => {
    if (reduced) {
      float.value = 0;
      blink.value = 1;
      return;
    }
    float.value = withRepeat(
      withTiming(1, { duration: 1600, easing: Easing.inOut(Easing.quad) }),
      -1,
      true,
    );
    blink.value = withRepeat(
      withSequence(
        withTiming(1, { duration: 2400 }),
        withTiming(0.15, { duration: 80 }),
        withTiming(1, { duration: 80 }),
      ),
      -1,
      false,
    );
  }, [blink, float, reduced]);

  const bodyStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: reduced ? 0 : interpolate(float.value, [0, 1], [1, -2]) }],
  }));
  const eyeStyle = useAnimatedStyle(() => ({
    transform: [{ scaleY: blink.value }],
  }));
  const dotStyle = useAnimatedStyle(() => ({
    opacity: reduced ? 1 : 0.45 + float.value * 0.55,
  }));

  return (
    <Animated.View style={[styles.robot, bodyStyle]}>
      <View style={styles.antenna}>
        <Animated.View style={[styles.antennaDot, dotStyle]} />
        <View style={styles.antennaStem} />
      </View>
      <View style={styles.head}>
        <Animated.View style={[styles.eye, eyeStyle]} />
        <Animated.View style={[styles.eye, eyeStyle]} />
      </View>
    </Animated.View>
  );
}

/** Fixed chat button on Home. Opens the guide on its own page. */
export function GuideHomeEntry() {
  const { t } = useTranslation();
  const label = t('guide.entryHome');
  const bottom = useTabBarScrollInset(12);
  const reduced = useReducedMotion();
  const ring = useSharedValue(0);

  useEffect(() => {
    if (reduced) {
      ring.value = 0;
      return;
    }
    ring.value = withRepeat(
      withTiming(1, { duration: 1800, easing: Easing.inOut(Easing.quad) }),
      -1,
      true,
    );
  }, [reduced, ring]);

  const ringStyle = useAnimatedStyle(() => ({
    opacity: reduced ? 0 : 0.45 - ring.value * 0.3,
    transform: [{ scale: reduced ? 1 : 1 + ring.value * 0.08 }],
  }));

  return (
    <Pressable
      onPress={() => router.push('/guide')}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={8}
      style={({ pressed }) => [styles.fab, { bottom }, pressed && styles.pressed]}
    >
      <Animated.View pointerEvents="none" style={[styles.ring, ringStyle]} />
      <RobotMark reduced={reduced} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  fab: {
    position: 'absolute',
    right: 16,
    width: 52,
    height: 52,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.navy,
    borderWidth: 1,
    borderColor: '#1E4E73',
    overflow: 'hidden',
    zIndex: 20,
    shadowColor: '#0B2A43',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.22,
    shadowRadius: 14,
    elevation: 6,
  },
  ring: {
    position: 'absolute',
    top: 5,
    right: 5,
    bottom: 5,
    left: 5,
    borderRadius: 21,
    borderWidth: 1.5,
    borderColor: 'rgba(255, 255, 255, 0.55)',
  },
  robot: {
    alignItems: 'center',
  },
  antenna: {
    alignItems: 'center',
  },
  antennaDot: {
    width: 5,
    height: 5,
    borderRadius: 3,
    backgroundColor: colors.yellow,
  },
  antennaStem: {
    width: 1.5,
    height: 4,
    backgroundColor: colors.white,
  },
  head: {
    width: 18,
    height: 14,
    borderRadius: 5,
    borderWidth: 1.5,
    borderColor: colors.white,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  eye: {
    width: 3,
    height: 3,
    borderRadius: 2,
    backgroundColor: colors.yellow,
  },
  pressed: {
    opacity: 0.9,
    transform: [{ scale: 0.97 }],
  },
});
