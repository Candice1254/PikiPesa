import React from 'react';
import { ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import { Card, Pill, PrimaryButton } from '../components/Ui';
import { useI18n } from '../i18n';
import { border, colors, fonts, radius, type } from '../theme/tokens';
import { formatKes, formatUsd, type RiderDashboard } from '../types/models';

export function CreditScreen({ dashboard }: { dashboard: RiderDashboard }) {
  const { t } = useI18n();
  const { rider, creditHealth } = dashboard;
  const pct = Math.min(100, Math.max(4, Math.round(((creditHealth.score - 300) / 550) * 100)));

  async function handleShareSaccoReport() {
    const report = [
      `PIKIPESA VERIFIED RIDER INCOME & CREDIT SUMMARY`,
      `Rider: ${rider.fullName} (${rider.bikePlate})`,
      `Stage: ${rider.stageName}`,
      `Phone: ${rider.phoneNumber} · ID: ${rider.nationalIdMasked}`,
      `---`,
      `PikiPesa Score: ${creditHealth.score}/850 (${creditHealth.tier})`,
      `Verified Trips: ${creditHealth.verifiedFaresCount}`,
      `Est. Weekly Income: ${formatKes(creditHealth.estimatedWeeklyIncomeKes)}`,
      `Dollar Vault Savings: ${formatUsd(dashboard.vaultBalanceUsd)}`,
      `Save Consistency: ${creditHealth.savingsConsistencyPct}%`,
      `Est. SACCO Limit: ${formatKes(creditHealth.eligibleSaccoLimitKes)}`,
    ].join('\n');

    await Share.share({ message: report });
  }

  const tiles = [
    { label: t.weekly, value: formatKes(creditHealth.estimatedWeeklyIncomeKes) },
    { label: t.sacco, value: formatKes(creditHealth.eligibleSaccoLimitKes) },
    { label: t.trips, value: String(creditHealth.verifiedFaresCount) },
    { label: t.consistency, value: `${creditHealth.savingsConsistencyPct}%` },
  ];

  return (
    <ScrollView style={styles.root} contentContainerStyle={styles.scroll}>
      <Text style={styles.title}>{t.creditTitle}</Text>

      {/* Reflector Score Hero (radius 28, 1.5 ink border) */}
      <View style={styles.heroCard}>
        <View style={styles.heroTop}>
          <Text style={styles.heroLabel}>{t.score}</Text>
          <Pill label={creditHealth.tier} tone="ink" />
        </View>

        <View style={styles.scoreRow}>
          <Text style={styles.scoreNum}>{creditHealth.score}</Text>
          <Text style={styles.scoreOutOf}>{t.outOf} 850</Text>
        </View>

        {/* Range Bar with 20pt Reflector knob & 3pt ink ring */}
        <View style={styles.rangeWrap}>
          <View style={styles.rangeTrack}>
            <View style={[styles.rangeFill, { width: `${pct}%` }]} />
          </View>
          <View style={[styles.rangeKnob, { left: `${pct}%` }]} />
        </View>
        <View style={styles.scaleRow}>
          <Text style={styles.scaleText}>300</Text>
          <Text style={styles.scaleText}>850</Text>
        </View>

        <Text style={styles.trendText}>{t.scoreUp}</Text>
      </View>

      {/* 2x2 Metric Cards */}
      <View style={styles.grid}>
        {tiles.map((tile) => (
          <Card key={tile.label} style={styles.tileCard}>
            <Text style={type.label}>{tile.label}</Text>
            <Text style={styles.tileVal} numberOfLines={1} adjustsFontSizeToFit>
              {tile.value}
            </Text>
          </Card>
        ))}
      </View>

      <PrimaryButton title={t.share} onPress={handleShareSaccoReport} />

      {/* Grow your limit: 01-03 */}
      <View style={{ gap: 10 }}>
        <Text style={type.section}>{t.grow}</Text>
        <Card style={{ paddingVertical: 4 }}>
          {t.tips.map(([tipTitle, tipBody], idx) => (
            <View key={tipTitle} style={[styles.tipRow, idx > 0 && styles.tipDivider]}>
              <Text style={styles.tipNum}>0{idx + 1}</Text>
              <View style={{ flex: 1 }}>
                <Text style={styles.tipTitle}>{tipTitle}</Text>
                <Text style={styles.tipBody}>{tipBody}</Text>
              </View>
            </View>
          ))}
        </Card>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  scroll: { paddingHorizontal: 18, paddingTop: 14, paddingBottom: 32, gap: 16 },
  title: { ...type.screenTitle, color: colors.ink },
  heroCard: {
    backgroundColor: colors.accent,
    borderWidth: border.control,
    borderColor: colors.ink,
    borderRadius: radius.hero,
    padding: 22,
  },
  heroTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  heroLabel: {
    fontFamily: fonts.display,
    fontSize: 14,
    letterSpacing: 0.7,
    color: colors.ink,
  },
  scoreRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 10,
    marginTop: 8,
  },
  scoreNum: {
    fontFamily: fonts.display,
    fontSize: 104,
    lineHeight: 102,
    color: colors.ink,
    fontVariant: ['tabular-nums'],
  },
  scoreOutOf: {
    fontFamily: fonts.serifItalic,
    fontSize: 16,
    color: colors.inkSecondary,
  },
  rangeWrap: {
    height: 24,
    justifyContent: 'center',
    marginTop: 8,
    position: 'relative',
  },
  rangeTrack: {
    height: 10,
    borderRadius: 5,
    backgroundColor: 'rgba(26, 25, 22, 0.14)',
    overflow: 'hidden',
  },
  rangeFill: {
    height: '100%',
    backgroundColor: colors.ink,
    borderRadius: 5,
  },
  rangeKnob: {
    position: 'absolute',
    marginLeft: -10,
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: colors.accent,
    borderWidth: 3,
    borderColor: colors.ink,
  },
  scaleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 4,
  },
  scaleText: { fontFamily: fonts.serif, fontSize: 12, color: colors.inkSecondary },
  trendText: {
    fontFamily: fonts.serif,
    fontSize: 14,
    lineHeight: 20,
    color: colors.inkBody,
    marginTop: 14,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
  },
  tileCard: {
    width: '48%',
    padding: 15,
  },
  tileVal: {
    fontFamily: fonts.serifMedium,
    fontSize: 23,
    letterSpacing: -0.4,
    color: colors.ink,
    marginTop: 6,
    fontVariant: ['tabular-nums'],
  },
  tipRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingVertical: 13,
    gap: 14,
  },
  tipDivider: { borderTopWidth: border.hairline, borderTopColor: colors.divider },
  tipNum: { fontFamily: fonts.display, fontSize: 22, color: colors.ink, width: 28 },
  tipTitle: { fontFamily: fonts.serifSemibold, fontSize: 15, color: colors.ink },
  tipBody: { fontFamily: fonts.serif, fontSize: 13.5, lineHeight: 19, color: colors.inkSecondary, marginTop: 2 },
});
