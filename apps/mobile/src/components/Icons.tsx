import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { colors, fonts } from '../theme/tokens';

/**
 * "Coin Pair" (2c) — Chosen PikiPesa brand mark.
 * Built strictly from the 1024-grid geometry in the rebrand spec:
 * - Coin radius 225, centers (348, 512) & (675, 512), overlap 123
 * - Separation edge offset 20 left on right coin (cx=655)
 * - Horizontal rounded slot x=236..788 (w=552), h=77, centered vertically
 */
export function CoinPairIcon({ size = 40 }: { size?: number }) {
  const s = size / 1024;
  const coinD = 450 * s;
  const coinR = coinD / 2;
  const slotH = size < 30 ? Math.max(2.2, 92 * s) : 77 * s;

  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size * 0.225,
        backgroundColor: colors.ink,
        overflow: 'hidden',
        position: 'relative',
      }}
    >
      {/* Left coin */}
      <View
        style={{
          position: 'absolute',
          left: (348 - 225) * s,
          top: (512 - 225) * s,
          width: coinD,
          height: coinD,
          borderRadius: coinR,
          backgroundColor: colors.accent,
        }}
      />
      {/* Separation edge under right coin */}
      <View
        style={{
          position: 'absolute',
          left: (655 - 225) * s,
          top: (512 - 225) * s,
          width: coinD,
          height: coinD,
          borderRadius: coinR,
          backgroundColor: colors.ink,
        }}
      />
      {/* Right coin */}
      <View
        style={{
          position: 'absolute',
          left: (675 - 225) * s,
          top: (512 - 225) * s,
          width: coinD,
          height: coinD,
          borderRadius: coinR,
          backgroundColor: colors.accent,
        }}
      />
      {/* Continuous horizontal slot */}
      <View
        style={{
          position: 'absolute',
          left: 236 * s,
          top: (size - slotH) / 2,
          width: 552 * s,
          height: slotH,
          borderRadius: slotH / 2,
          backgroundColor: colors.ink,
        }}
      />
    </View>
  );
}

/**
 * Standalone Coin Pair mark (yellow coins on Road Ink background, e.g. PIN lock screen).
 * Aspect ratio from mark-on-dark: 777 wide x 450 high (scale from 1024 coin units).
 */
export function CoinPairMark({ width = 150 }: { width?: number }) {
  const s = width / 777;
  const height = 450 * s;
  const coinD = 450 * s;
  const coinR = coinD / 2;
  const slotH = 77 * s;

  return (
    <View style={{ width, height, position: 'relative' }}>
      <View
        style={{
          position: 'absolute',
          left: 0,
          top: 0,
          width: coinD,
          height: coinD,
          borderRadius: coinR,
          backgroundColor: colors.accent,
        }}
      />
      <View
        style={{
          position: 'absolute',
          left: 307 * s,
          top: 0,
          width: coinD,
          height: coinD,
          borderRadius: coinR,
          backgroundColor: colors.ink,
        }}
      />
      <View
        style={{
          position: 'absolute',
          left: 327 * s,
          top: 0,
          width: coinD,
          height: coinD,
          borderRadius: coinR,
          backgroundColor: colors.accent,
        }}
      />
      <View
        style={{
          position: 'absolute',
          left: 113 * s,
          top: (height - slotH) / 2,
          width: 552 * s,
          height: slotH,
          borderRadius: slotH / 2,
          backgroundColor: colors.ink,
        }}
      />
    </View>
  );
}

/**
 * Logo lockup: 40pt ink app-icon square + lowercase `pikipesa` in Clash Grotesk Semibold 30.
 */
export function LogoLockup({ iconSize = 40 }: { iconSize?: number }) {
  return (
    <View style={[styles.lockup, { gap: Math.round(iconSize * 0.25) }]}>
      <CoinPairIcon size={iconSize} />
      <Text style={styles.wordmark}>pikipesa</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  lockup: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  wordmark: {
    fontFamily: fonts.wordmark,
    fontSize: 30,
    letterSpacing: -0.9,
    color: colors.ink,
  },
});
