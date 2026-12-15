import React, { useEffect } from 'react';
import { StyleSheet, type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

import { motion } from '@/constants/theme';
import { useReducedMotion } from '@/hooks/useReducedMotion';

type Props = {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
};

/**
 * Slight upward settle on first mount. Content stays opaque so the previous
 * screen never shows through while the new page opens.
 */
export function ScreenEnter({ children, style }: Props) {
  const reduced = useReducedMotion();
  const progress = useSharedValue(reduced ? 1 : 0);

  useEffect(() => {
    if (reduced) {
      progress.value = 1;
      return;
    }
    progress.value = withTiming(1, {
      duration: motion.duration.fast,
      easing: Easing.out(Easing.cubic),
    });
  }, [progress, reduced]);

  const animatedStyle = useAnimatedStyle(() => ({
    opacity: 1,
    transform: [{ translateY: (1 - progress.value) * 6 }],
  }));

  return <Animated.View style={[styles.fill, animatedStyle, style]}>{children}</Animated.View>;
}

const styles = StyleSheet.create({
  fill: {
    flex: 1,
  },
});
