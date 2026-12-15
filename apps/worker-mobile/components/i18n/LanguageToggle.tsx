import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors } from '@/constants/theme';
import { useAppLocale } from '@/i18n/locale-provider';
import type { AppLanguage } from '@/i18n/types';

type LanguageToggleProps = {
  /** Lighter chrome for navy backgrounds (welcome / auth). */
  tone?: 'light' | 'dark';
};

const OPTIONS: {
  code: AppLanguage;
  flag: string;
}[] = [
  { code: 'en', flag: '🇬🇧' },
  { code: 'el', flag: '🇬🇷' },
];

function FlagOption({
  flag,
  selected,
  tone,
  onPress,
  accessibilityLabel,
}: {
  flag: string;
  selected: boolean;
  tone: 'light' | 'dark';
  onPress: () => void;
  accessibilityLabel: string;
}) {
  const light = tone === 'light';

  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      hitSlop={8}
      style={({ pressed }) => [
        styles.flagButton,
        selected && (light ? styles.flagOnLight : styles.flagOnDark),
        !selected && styles.flagIdle,
        pressed && styles.flagPressed,
      ]}
    >
      <Text style={styles.flag} allowFontScaling={false}>
        {flag}
      </Text>
    </Pressable>
  );
}

/** Flag-only language switch. Names stay in the accessibility label. */
export function LanguageToggle({ tone = 'dark' }: LanguageToggleProps) {
  const { language, setLocale, t } = useAppLocale();
  const light = tone === 'light';

  return (
    <View
      style={[styles.row, light ? styles.rowLight : styles.rowDark]}
      accessibilityRole="radiogroup"
      accessibilityLabel={t('common.selectLanguage')}
    >
      {OPTIONS.map((option) => (
        <FlagOption
          key={option.code}
          flag={option.flag}
          selected={language === option.code}
          tone={tone}
          onPress={() => {
            void setLocale(option.code);
          }}
          accessibilityLabel={`${
            option.code === 'en' ? t('a11y.selectEnglish') : t('a11y.selectGreek')
          }${language === option.code ? `, ${t('a11y.languageSelected')}` : ''}`}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    padding: 3,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
  },
  rowLight: {
    backgroundColor: 'rgba(7, 26, 47, 0.35)',
    borderColor: 'rgba(215, 238, 242, 0.14)',
  },
  rowDark: {
    backgroundColor: 'rgba(11, 42, 67, 0.04)',
    borderColor: 'rgba(11, 42, 67, 0.10)',
  },
  flagButton: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: 'transparent',
  },
  flagOnLight: {
    borderColor: colors.yellow,
    backgroundColor: 'rgba(228, 179, 52, 0.14)',
  },
  flagOnDark: {
    borderColor: colors.navy,
    backgroundColor: 'rgba(11, 42, 67, 0.05)',
  },
  flagIdle: {
    opacity: 0.62,
  },
  flagPressed: {
    opacity: 0.72,
  },
  flag: {
    fontSize: 16,
    lineHeight: 20,
    textAlign: 'center',
  },
});
