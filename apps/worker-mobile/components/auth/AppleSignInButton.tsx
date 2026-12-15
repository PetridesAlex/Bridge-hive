import * as AppleAuthentication from 'expo-apple-authentication';
import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { typography } from '@/constants/theme';
import { isAppleSignInAvailable } from '@/lib/apple-auth';
import { useAuth } from '@/providers/AuthProvider';

export function AppleSignInButton({
  onSuccess,
  compact = false,
  glass = false,
}: {
  onSuccess?: () => void;
  compact?: boolean;
  /** White button for the navy/glass auth surfaces. */
  glass?: boolean;
}) {
  const { signInWithApple } = useAuth();
  const [available, setAvailable] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string>();
  const lock = useRef(false);

  useEffect(() => {
    let active = true;
    void isAppleSignInAvailable().then((ok) => {
      if (active) setAvailable(ok);
    });
    return () => {
      active = false;
    };
  }, []);

  if (!available) return null;

  const height = compact ? 48 : 50;

  const onPress = async () => {
    if (lock.current) return;
    lock.current = true;
    setLoading(true);
    setError(undefined);
    try {
      const result = await signInWithApple();
      if (result.error) {
        setError(result.error);
        return;
      }
      if (!result.cancelled) onSuccess?.();
    } finally {
      setLoading(false);
      lock.current = false;
    }
  };

  return (
    <View style={[styles.wrap, compact && styles.wrapCompact]}>
      <View style={[styles.frame, compact && styles.frameCompact, { height }]}>
        <AppleAuthentication.AppleAuthenticationButton
          buttonType={AppleAuthentication.AppleAuthenticationButtonType.CONTINUE}
          buttonStyle={
            glass
              ? AppleAuthentication.AppleAuthenticationButtonStyle.WHITE
              : AppleAuthentication.AppleAuthenticationButtonStyle.BLACK
          }
          cornerRadius={height / 2}
          style={[styles.button, { height }]}
          onPress={() => void onPress()}
        />
        {loading ? (
          <View style={[styles.busy, { borderRadius: height / 2 }]} pointerEvents="auto">
            <ActivityIndicator color={glass ? '#000000' : '#FFFFFF'} />
          </View>
        ) : null}
      </View>
      {error ? (
        <Text style={styles.error} accessibilityLiveRegion="polite">
          {error}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 8, width: '100%' },
  wrapCompact: { alignItems: 'center' },
  frame: { width: '100%' },
  frameCompact: { maxWidth: 280 },
  button: { width: '100%' },
  busy: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.55)',
  },
  error: {
    fontFamily: typography.fonts.regular,
    fontSize: 13,
    color: '#EA4335',
    textAlign: 'center',
    lineHeight: 18,
  },
});
