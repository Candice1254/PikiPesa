import React, { useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { CoinPairMark } from '../components/Icons';
import { PinPad } from '../components/PinPad';
import { useI18n } from '../i18n';
import { verifyRiderPin } from '../storage/preferences';
import { colors, fonts } from '../theme/tokens';

export function PinLockScreen({
  riderId,
  riderName,
  onUnlocked,
  onSwitchAccount,
}: {
  riderId: string;
  riderName: string;
  onUnlocked: () => void;
  onSwitchAccount: () => void;
}) {
  const { t } = useI18n();
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);

  const firstName = riderName.split(' ')[0] || 'Rider';

  async function handleChange(next: string) {
    setPin(next);
    setError(null);
    if (next.length === 4) {
      const ok = await verifyRiderPin(riderId, next);
      if (ok) {
        onUnlocked();
      } else {
        setError('Incorrect PIN. Try again.');
        setPin('');
      }
    }
  }

  return (
    <View style={styles.root}>
      <View style={styles.top}>
        <CoinPairMark width={150} />
        <Text style={styles.title}>
          {t.welcomeBack}
          {'\n'}
          <Text style={styles.nameAccent}>{firstName}</Text>
        </Text>
        <Text style={styles.sub}>{t.pinSub}</Text>
      </View>

      <PinPad pin={pin} onChange={handleChange} error={error} />

      <TouchableOpacity
        activeOpacity={0.85}
        onPress={onSwitchAccount}
        style={styles.switchBtn}
      >
        <Text style={styles.switchText}>{t.switchAcct}</Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.ink,
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 40,
    paddingBottom: 28,
    paddingHorizontal: 24,
  },
  top: { alignItems: 'center' },
  title: {
    fontFamily: fonts.display,
    fontSize: 38,
    lineHeight: 49,
    color: colors.inkOnDark,
    textAlign: 'center',
    marginTop: 22,
  },
  nameAccent: {
    color: colors.accent,
  },
  sub: {
    fontFamily: fonts.serif,
    fontSize: 15.5,
    color: colors.inkOnDarkMuted,
    marginTop: 8,
  },
  switchBtn: { paddingVertical: 10 },
  switchText: {
    fontFamily: fonts.serif,
    fontSize: 15,
    color: colors.inkOnDark,
    textDecorationLine: 'underline',
  },
});
