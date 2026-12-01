import React, { useState } from 'react';
import {
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { api } from '../api/client';
import { getLocalVaultSecret, signUnsignedStellarTxXdr } from '../crypto/stellarVault';
import { useI18n } from '../i18n';
import {
  DEFAULT_GOALS,
  saveRiderGoal,
  type SavingsGoal,
} from '../storage/preferences';
import { Card, Field, Pill, PrimaryButton, ToggleSwitch } from '../components/Ui';
import { border, colors, fonts, radius, type } from '../theme/tokens';
import { formatKes, formatUsd, type RiderDashboard } from '../types/models';

const PCT_OPTIONS = [5, 10, 15, 20, 25];

export function VaultRuleScreen({
  dashboard,
  goal,
  onGoalChanged,
  onUpdated,
}: {
  dashboard: RiderDashboard;
  goal: SavingsGoal;
  onGoalChanged: (next: SavingsGoal) => void;
  onUpdated: () => Promise<void>;
}) {
  const { t } = useI18n();
  const { rider, fxRateKesPerUsd } = dashboard;
  const initialRule = rider.sweepRule;

  const [enabled, setEnabled] = useState(initialRule?.enabled ?? true);
  const [percentage, setPercentage] = useState(initialRule?.percentage ?? 10);
  const [minFareText, setMinFareText] = useState(String(initialRule?.minFareKes ?? 50));

  const [saving, setSaving] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [activating, setActivating] = useState(false);
  const [revealedKey, setRevealedKey] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const minFareKes = Math.max(10, Number(minFareText.replace(/\D/g, '')) || 50);
  const sampleFare = 500;
  const sampleSweptKes = enabled ? Math.round((sampleFare * percentage) / 100) : 0;
  const sampleUsd = sampleSweptKes / fxRateKesPerUsd;

  async function handleSaveRule() {
    setSaving(true);
    setFeedback(null);
    try {
      await api.updateSweepRule(rider.id, { enabled, percentage, minFareKes });
      await onUpdated();
      setFeedback(
        enabled
          ? `${t.saving} ${percentage}% (${formatKes(minFareKes)}+).`
          : t.paused,
      );
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Unable to save rule');
    } finally {
      setSaving(false);
    }
  }

  async function handlePickGoal(next: SavingsGoal) {
    await saveRiderGoal(rider.id, next);
    onGoalChanged(next);
  }

  async function handleVerifyVault() {
    setVerifying(true);
    setFeedback(null);
    try {
      const report = await api.reconcileVault(rider.id);
      await onUpdated();
      setFeedback(
        `${t.secured}: ${formatUsd(report.ledgerUsdBalance)}${
          report.recovered > 0 ? ` · +${report.recovered} recovered` : ''
        }`,
      );
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Could not check balance');
    } finally {
      setVerifying(false);
    }
  }

  async function handleEnableDirectVault() {
    setActivating(true);
    setFeedback(null);
    try {
      const secret = await getLocalVaultSecret(rider.stellarPublicKey);
      if (!secret) {
        setFeedback('Recovery key is stored on the original onboarding phone.');
        return;
      }
      const trust = await api.getTrustlineXdr(rider.id);
      if (!trust.alreadyActive && trust.xdr) {
        const signed = signUnsignedStellarTxXdr(trust.xdr, trust.networkPassphrase, secret);
        await api.submitSignedTrustline(rider.id, signed);
        await onUpdated();
      }
      setFeedback('Direct Vault active.');
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Could not enable direct vault');
    } finally {
      setActivating(false);
    }
  }

  async function handleToggleBackupKey() {
    if (revealedKey) {
      setRevealedKey(null);
      return;
    }
    const secret = await getLocalVaultSecret(rider.stellarPublicKey);
    setRevealedKey(secret || 'Stored on the original device used during onboarding.');
  }

  return (
    <ScrollView
      style={styles.root}
      contentContainerStyle={styles.scroll}
      keyboardShouldPersistTaps="handled"
    >
      <Text style={styles.title}>{t.vaultTitle}</Text>

      {feedback ? (
        <View style={styles.toast}>
          <Text style={styles.toastText}>{feedback}</Text>
        </View>
      ) : null}

      {/* Rule Card */}
      <Card style={{ gap: 14 }}>
        <View style={styles.rowBetween}>
          <View style={{ flex: 1 }}>
            <Text style={type.cardTitle}>{t.autoOn}</Text>
            <Text style={styles.subText}>{t.autoOnSub}</Text>
          </View>
          <ToggleSwitch value={enabled} onValueChange={setEnabled} />
        </View>

        <View style={styles.divider} />

        <View>
          <Text style={[type.label, { marginBottom: 8 }]}>{t.pct}</Text>
          <View style={styles.pctRow}>
            {PCT_OPTIONS.map((pct) => {
              const selected = percentage === pct;
              return (
                <TouchableOpacity
                  key={pct}
                  activeOpacity={0.85}
                  onPress={() => setPercentage(pct)}
                  style={[styles.pctChip, selected && styles.pctChipActive]}
                >
                  <Text style={[styles.pctText, selected && styles.pctTextActive]}>
                    {pct}%
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>

        <Field
          label={t.above}
          prefix="KES"
          keyboardType="number-pad"
          value={minFareText}
          onChangeText={(txt) => setMinFareText(txt.replace(/\D/g, ''))}
          placeholder="50"
        />

        {/* Example Box (Reflector soft, radius 16) */}
        <View style={styles.exampleBox}>
          <Text style={styles.exampleItalic}>{t.example}</Text>
          <View style={styles.rowBetween}>
            <Text style={styles.examplePair}>
              {t.youKeep} <Text style={styles.exampleBold}>{formatKes(sampleFare - sampleSweptKes)}</Text>
            </Text>
            <Text style={styles.examplePair}>
              {t.vaultGets} <Text style={styles.exampleBold}>{formatUsd(sampleUsd)}</Text>
            </Text>
          </View>
        </View>

        <PrimaryButton title={t.saveRule} compact loading={saving} onPress={handleSaveRule} />
      </Card>

      {/* Goal Card */}
      <Card style={{ gap: 10 }}>
        <Text style={type.cardTitle}>{t.myGoal}</Text>
        {DEFAULT_GOALS.map((g, idx) => {
          const selected = g.id === goal.id;
          const localizedName = t.goals[idx] || g.title;
          return (
            <TouchableOpacity
              key={g.id}
              activeOpacity={0.85}
              onPress={() => handlePickGoal({ ...g, title: localizedName })}
              style={[styles.goalRow, selected && styles.goalRowActive]}
            >
              <View style={styles.goalLeft}>
                <View style={[styles.radio, selected && styles.radioOn]}>
                  {selected ? <View style={styles.radioDot} /> : null}
                </View>
                <Text style={styles.goalName}>{localizedName}</Text>
              </View>
              <Text style={styles.goalTarget}>${g.targetUsd.toLocaleString('en-US')}</Text>
            </TouchableOpacity>
          );
        })}
      </Card>

      {/* Protection Card (Ink, radius 24) */}
      <View style={styles.protCard}>
        <View style={styles.protTop}>
          <Text style={styles.protTitle}>{t.protection}</Text>
          <Pill
            label={rider.trustlineActive ? 'Direct Vault' : t.secured}
            tone="onDark"
          />
        </View>
        <Text style={styles.protBody}>{t.protectionBody}</Text>

        <View style={styles.protButtons}>
          <PrimaryButton
            title={revealedKey ? t.hideKey : t.viewKey}
            variant="outlineOnDark"
            onPress={handleToggleBackupKey}
            style={{ flex: 1 }}
          />
          <PrimaryButton
            title={t.verify}
            variant="outlineOnDark"
            loading={verifying}
            onPress={handleVerifyVault}
            style={{ flex: 1 }}
          />
        </View>

        {!rider.trustlineActive ? (
          <PrimaryButton
            title={t.enableDirect}
            variant="outlineOnDark"
            loading={activating}
            onPress={handleEnableDirectVault}
            style={{ marginTop: 10 }}
          />
        ) : null}

        {revealedKey ? (
          <View style={styles.secretBox}>
            <Text style={styles.secretLabel}>KEEP PRIVATE — WRITE DOWN SAFELY</Text>
            <Text style={styles.secretMono} selectable>
              {revealedKey}
            </Text>
          </View>
        ) : null}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  scroll: { paddingHorizontal: 18, paddingTop: 14, paddingBottom: 32, gap: 16 },
  title: { ...type.screenTitle, color: colors.ink },
  toast: {
    backgroundColor: colors.accentSoft,
    borderWidth: border.control,
    borderColor: colors.ink,
    borderRadius: radius.sm,
    padding: 12,
  },
  toastText: { fontFamily: fonts.serifMedium, fontSize: 13.5, color: colors.ink },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 10,
  },
  subText: { fontFamily: fonts.serif, fontSize: 13.5, color: colors.inkSecondary, marginTop: 2 },
  divider: { height: 1, backgroundColor: colors.divider },
  pctRow: { flexDirection: 'row', gap: 6 },
  pctChip: {
    flex: 1,
    height: 48,
    borderRadius: radius.sm,
    borderWidth: border.control,
    borderColor: colors.ink,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'transparent',
  },
  pctChipActive: { backgroundColor: colors.ink },
  pctText: { fontFamily: fonts.display, fontSize: 17, color: colors.ink },
  pctTextActive: { color: colors.accent },
  exampleBox: {
    backgroundColor: colors.accentSoft,
    borderRadius: 16,
    padding: 14,
    gap: 6,
  },
  exampleItalic: { fontFamily: fonts.serifItalic, fontSize: 13.5, color: colors.inkSecondary },
  examplePair: { fontFamily: fonts.serif, fontSize: 14.5, color: colors.ink },
  exampleBold: { fontFamily: fonts.serifSemibold, color: colors.ink },
  goalRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 14,
    borderRadius: 16,
    borderWidth: border.hairline,
    borderColor: colors.border,
  },
  goalRowActive: {
    backgroundColor: colors.accentSoft,
    borderWidth: border.control,
    borderColor: colors.ink,
  },
  goalLeft: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  radio: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: border.control,
    borderColor: colors.ink,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
  },
  radioOn: { backgroundColor: colors.ink },
  radioDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.accent },
  goalName: { fontFamily: fonts.serifMedium, fontSize: 15.5, color: colors.ink },
  goalTarget: {
    fontFamily: fonts.serifMedium,
    fontSize: 15.5,
    color: colors.ink,
    fontVariant: ['tabular-nums'],
  },
  protCard: {
    backgroundColor: colors.ink,
    borderRadius: radius.xl,
    padding: 20,
  },
  protTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 10,
  },
  protTitle: {
    flex: 1,
    fontFamily: fonts.display,
    fontSize: 22,
    lineHeight: 23,
    color: colors.accent,
  },
  protBody: {
    ...type.bodySm,
    color: colors.inkOnDarkMuted,
    marginTop: 10,
    marginBottom: 16,
  },
  protButtons: { flexDirection: 'row', gap: 10 },
  secretBox: {
    backgroundColor: 'rgba(243, 240, 232, 0.08)',
    borderRadius: radius.sm,
    padding: 12,
    marginTop: 12,
  },
  secretLabel: {
    fontFamily: fonts.display,
    fontSize: 12,
    letterSpacing: 0.5,
    color: colors.accent,
    marginBottom: 4,
  },
  secretMono: {
    ...type.mono,
    color: colors.inkOnDark,
  },
});
