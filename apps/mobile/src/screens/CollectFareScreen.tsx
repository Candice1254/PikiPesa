import React, { useState } from 'react';
import {
  Linking,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { api } from '../api/client';
import { TillCardContent } from '../components/Sheets';
import { Card, Field, PrimaryButton, SegmentedControl } from '../components/Ui';
import { useI18n } from '../i18n';
import { border, colors, fonts, radius, type } from '../theme/tokens';
import { formatKes, formatUsd, type RiderDashboard } from '../types/models';

const QUICK_FARES = ['50', '100', '150', '200', '300'];

export function CollectFareScreen({
  dashboard,
  onFareCompleted,
}: {
  dashboard: RiderDashboard;
  onFareCompleted: () => Promise<void>;
}) {
  const { t } = useI18n();
  const { rider, fxRateKesPerUsd } = dashboard;
  const rule = rider.sweepRule;

  const [mode, setMode] = useState<'prompt' | 'till'>('prompt');
  const [customerPhone, setCustomerPhone] = useState('');
  const [amountText, setAmountText] = useState('300');
  const [tripNote, setTripNote] = useState('');
  const [loading, setLoading] = useState(false);
  const [confirmation, setConfirmation] = useState<{
    title: string;
    detail: string;
    explorerUrl?: string | null;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const amountKes = Math.max(0, Number(amountText.replace(/\D/g, '')) || 0);
  const pct = rule?.enabled ? rule.percentage : 0;
  const minFare = rule?.minFareKes ?? 50;
  const eligibleForSweep = pct > 0 && amountKes >= minFare;
  const sweptKes = eligibleForSweep ? Math.round((amountKes * pct) / 100) : 0;
  const sweptUsd = sweptKes / fxRateKesPerUsd;

  async function handleSendPrompt() {
    setError(null);
    setConfirmation(null);
    if (!customerPhone.trim()) {
      setError('Enter the passenger M-Pesa phone number.');
      return;
    }
    if (amountKes <= 0) {
      setError('Enter a valid fare amount in KES.');
      return;
    }

    setLoading(true);
    try {
      const normalizedInput = customerPhone.trim().startsWith('0') || customerPhone.trim().startsWith('254')
        ? customerPhone.trim()
        : `254${customerPhone.trim().replace(/^\+254/, '')}`;

      const res = await api.triggerStkPush({
        riderId: rider.id,
        customerPhone: normalizedInput,
        amountKes,
        description: tripNote.trim() || 'Boda Fare',
      });

      const txHash = res.settlement?.stellarTxHash;
      const explorerUrl =
        txHash && dashboard.stellarNetwork !== 'simulated'
          ? `https://stellar.expert/explorer/${
              dashboard.stellarNetwork === 'mainnet' ? 'public' : 'testnet'
            }/tx/${txHash}`
          : null;

      setConfirmation({
        title: res.settledImmediately
          ? `${t.received} · ${res.fare?.mpesaReceiptNumber}`
          : t.mpesaPrompt,
        detail: res.settledImmediately
          ? `${formatKes(amountKes)} received. ${formatUsd(
              res.settlement?.usdAmount ?? 0,
            )} ${t.toVault}.`
          : 'Ask the passenger to enter their M-Pesa PIN to complete payment.',
        explorerUrl,
      });
      await onFareCompleted();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send M-Pesa prompt');
    } finally {
      setLoading(false);
    }
  }

  return (
    <ScrollView
      style={styles.root}
      contentContainerStyle={styles.scroll}
      keyboardShouldPersistTaps="handled"
    >
      <Text style={styles.title}>{t.collectTitle}</Text>

      <SegmentedControl
        value={mode}
        onChange={(next) => {
          setMode(next);
          setError(null);
        }}
        options={[
          { value: 'prompt', label: t.mpesaPrompt },
          { value: 'till', label: t.tillCard },
        ]}
      />

      {mode === 'prompt' ? (
        <View style={{ gap: 16 }}>
          {error ? (
            <View style={styles.errorBox}>
              <Text style={styles.errorText}>{error}</Text>
            </View>
          ) : null}

          {confirmation ? (
            <View style={styles.confirmBox}>
              <Text style={styles.confirmTitle}>{confirmation.title}</Text>
              <Text style={styles.confirmDesc}>{confirmation.detail}</Text>
              {confirmation.explorerUrl ? (
                <TouchableOpacity
                  onPress={() => Linking.openURL(confirmation.explorerUrl!)}
                  style={{ marginTop: 8 }}
                >
                  <Text style={styles.proofLink}>View receipt proof ↗</Text>
                </TouchableOpacity>
              ) : null}
            </View>
          ) : null}

          {/* Amount Card (radius 24) */}
          <Card style={styles.amountCard}>
            <Text style={type.label}>{t.amount}</Text>
            <View style={styles.amountRow}>
              <Text style={styles.amountPrefix}>KES</Text>
              <TextInput
                value={amountText}
                onChangeText={(txt) => setAmountText(txt.replace(/\D/g, ''))}
                keyboardType="number-pad"
                placeholder="0"
                placeholderTextColor={colors.inkMuted}
                style={styles.amountInput}
              />
            </View>

            <View style={styles.chipRow}>
              {QUICK_FARES.map((val) => {
                const selected = String(amountKes) === val;
                return (
                  <TouchableOpacity
                    key={val}
                    activeOpacity={0.85}
                    onPress={() => setAmountText(val)}
                    style={[styles.amountChip, selected && styles.amountChipActive]}
                  >
                    <Text style={styles.amountChipText}>{val}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </Card>

          <View>
            <Field
              label={t.passenger}
              prefix="+254"
              keyboardType="phone-pad"
              value={customerPhone}
              onChangeText={setCustomerPhone}
              placeholder="712 345 678"
            />
            <Field
              label={t.note}
              optional
              value={tripNote}
              onChangeText={setTripNote}
              placeholder="e.g. Kangemi to Westlands"
            />
          </View>

          {/* Split Box (1.5 ink border, radius 18, 2 columns) */}
          <View style={styles.splitBox}>
            <View style={styles.splitLeft}>
              <Text style={styles.splitSmall}>{t.toMpesa}</Text>
              <Text style={styles.splitVal}>{formatKes(amountKes - sweptKes)}</Text>
            </View>
            <View
              style={[
                styles.splitRight,
                { backgroundColor: eligibleForSweep ? colors.accent : colors.surface },
              ]}
            >
              <Text style={styles.splitSmall}>
                {eligibleForSweep ? `${t.toVault} · ${pct}%` : t.noSweep}
              </Text>
              <Text style={styles.splitVal}>
                {eligibleForSweep ? formatUsd(sweptUsd) : '$0.00'}
              </Text>
            </View>
          </View>

          <PrimaryButton
            title={loading ? t.waiting : `${t.send} · ${formatKes(amountKes)}`}
            disabled={loading}
            onPress={handleSendPrompt}
          />
        </View>
      ) : (
        <TillCardContent rider={rider} />
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  scroll: { paddingHorizontal: 18, paddingTop: 14, paddingBottom: 30, gap: 16 },
  title: { ...type.screenTitle, color: colors.ink },
  amountCard: {
    borderRadius: radius.xl,
    padding: 18,
  },
  amountRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 8,
    marginVertical: 8,
  },
  amountPrefix: {
    fontFamily: fonts.serif,
    fontSize: 24,
    color: colors.inkSecondary,
  },
  amountInput: {
    flex: 1,
    fontFamily: fonts.serifMedium,
    fontSize: 58,
    letterSpacing: -1.5,
    color: colors.ink,
    paddingVertical: 0,
    fontVariant: ['tabular-nums'],
  },
  chipRow: { flexDirection: 'row', gap: 6, marginTop: 6 },
  amountChip: {
    flex: 1,
    height: 40,
    borderRadius: radius.pill,
    borderWidth: border.control,
    borderColor: colors.ink,
    backgroundColor: 'transparent',
    alignItems: 'center',
    justifyContent: 'center',
  },
  amountChipActive: { backgroundColor: colors.accent },
  amountChipText: { fontFamily: fonts.serifMedium, fontSize: 14, color: colors.ink },
  splitBox: {
    flexDirection: 'row',
    borderWidth: border.control,
    borderColor: colors.ink,
    borderRadius: radius.md,
    overflow: 'hidden',
    backgroundColor: colors.surface,
  },
  splitLeft: {
    flex: 1,
    padding: 14,
    borderRightWidth: border.control,
    borderRightColor: colors.ink,
  },
  splitRight: {
    flex: 1,
    padding: 14,
  },
  splitSmall: { fontFamily: fonts.serif, fontSize: 12.5, color: colors.inkSecondary },
  splitVal: {
    fontFamily: fonts.serifMedium,
    fontSize: 22,
    letterSpacing: -0.4,
    color: colors.ink,
    marginTop: 4,
    fontVariant: ['tabular-nums'],
  },
  errorBox: {
    borderWidth: border.control,
    borderColor: colors.danger,
    backgroundColor: colors.surface,
    borderRadius: radius.sm,
    padding: 12,
  },
  errorText: { fontFamily: fonts.serif, fontSize: 13.5, color: colors.danger },
  confirmBox: {
    backgroundColor: colors.accentSoft,
    borderWidth: border.control,
    borderColor: colors.ink,
    borderRadius: radius.md,
    padding: 14,
  },
  confirmTitle: { fontFamily: fonts.display, fontSize: 20, color: colors.ink },
  confirmDesc: { ...type.bodySm, color: colors.inkBody, marginTop: 4 },
  proofLink: {
    fontFamily: fonts.serifMedium,
    fontSize: 13.5,
    color: colors.ink,
    textDecorationLine: 'underline',
  },
});
