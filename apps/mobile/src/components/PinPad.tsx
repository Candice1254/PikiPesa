import React, { useEffect, useRef } from 'react';
import {
  Animated,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { colors, fonts } from '../theme/tokens';

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', '⌫'];

export function PinPad({
  pin,
  onChange,
  error,
  light,
}: {
  pin: string;
  onChange: (next: string) => void;
  error?: string | null;
  light?: boolean;
}) {
  const shakeX = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!error) return;
    Animated.sequence([
      Animated.timing(shakeX, { toValue: -8, duration: 50, useNativeDriver: true }),
      Animated.timing(shakeX, { toValue: 8, duration: 60, useNativeDriver: true }),
      Animated.timing(shakeX, { toValue: -6, duration: 60, useNativeDriver: true }),
      Animated.timing(shakeX, { toValue: 6, duration: 60, useNativeDriver: true }),
      Animated.timing(shakeX, { toValue: 0, duration: 70, useNativeDriver: true }),
    ]).start();
  }, [error, shakeX]);

  function handlePress(k: string) {
    if (!k) return;
    if (k === '⌫') {
      onChange(pin.slice(0, -1));
      return;
    }
    if (pin.length < 4) {
      onChange(pin + k);
    }
  }

  return (
    <View style={styles.wrap}>
      <Animated.View style={[styles.dotsRow, { transform: [{ translateX: shakeX }] }]}>
        {[0, 1, 2, 3].map((i) => {
          const filled = i < pin.length;
          return (
            <View
              key={i}
              style={[
                styles.dot,
                filled
                  ? light
                    ? styles.dotFilledLight
                    : styles.dotFilledDark
                  : styles.dotEmpty,
                error ? styles.dotError : null,
              ]}
            />
          );
        })}
      </Animated.View>

      {error ? <Text style={styles.err}>{error}</Text> : <View style={styles.errSpacer} />}

      <View style={styles.grid}>
        {KEYS.map((k, idx) => {
          const isDigit = Boolean(k) && k !== '⌫';
          return (
            <Pressable
              key={idx}
              disabled={!k}
              onPress={() => handlePress(k)}
              style={({ pressed }) => [
                styles.key,
                isDigit &&
                  (light
                    ? styles.keyDigitLight
                    : pressed
                    ? styles.keyDigitDarkPressed
                    : styles.keyDigitDark),
                !isDigit && styles.keyNoFill,
              ]}
            >
              <Text
                style={[
                  styles.keyText,
                  light ? { color: colors.ink } : { color: colors.inkOnDark },
                ]}
              >
                {k}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: 'center', width: '100%' },
  dotsRow: { flexDirection: 'row', gap: 18, marginVertical: 14 },
  dot: {
    width: 16,
    height: 16,
    borderRadius: 8,
  },
  dotEmpty: {
    borderWidth: 2,
    borderColor: colors.inkSecondary,
    backgroundColor: 'transparent',
  },
  dotFilledDark: {
    backgroundColor: colors.accent,
    borderWidth: 0,
  },
  dotFilledLight: {
    backgroundColor: colors.ink,
    borderWidth: 0,
  },
  dotError: {
    borderColor: colors.danger,
  },
  err: {
    fontFamily: fonts.serif,
    color: colors.danger,
    fontSize: 13.5,
    height: 22,
    marginBottom: 10,
  },
  errSpacer: { height: 22, marginBottom: 10 },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    width: 76 * 3 + 26 * 2,
    justifyContent: 'space-between',
    rowGap: 14,
  },
  key: {
    width: 76,
    height: 76,
    borderRadius: 38,
    alignItems: 'center',
    justifyContent: 'center',
  },
  keyDigitDark: {
    backgroundColor: 'rgba(243, 240, 232, 0.08)',
  },
  keyDigitDarkPressed: {
    backgroundColor: 'rgba(243, 240, 232, 0.16)',
  },
  keyDigitLight: {
    backgroundColor: colors.surface,
    borderWidth: 1.5,
    borderColor: colors.ink,
  },
  keyNoFill: {
    backgroundColor: 'transparent',
  },
  keyText: {
    fontFamily: fonts.serif,
    fontSize: 30,
  },
});
