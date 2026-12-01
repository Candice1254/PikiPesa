import React, { useMemo, useState } from 'react';
import {
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { CoinPairIcon } from '../components/Icons';
import { CashOutSheet, ReceiptSheet, TillCardSheet } from '../components/Sheets';
import { Card } from '../components/Ui';
import { useI18n } from '../i18n';
import { saveBalanceHidden, type SavingsGoal } from '../storage/preferences';
import { border, colors, fonts, radius, spacing, type } from '../theme/tokens';
import {
  formatKes,
  formatUsd,
  type FareActivity,
  type RiderDashboard,
} from '../types/models';

function formatClock(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
}

export function DashboardScreen({
  dashboard,
  goal,
  balanceHidden,
  onToggleHidden,
  refreshing,
  onRefresh,
  onOpenCollect,
  onOpenRules,
  onOpenCredit,
}: {
  dashboard: RiderDashboard;
  goal: SavingsGoal;
  balanceHidden: boolean;
  onToggleHidden: (hidden: boolean) => void;
  refreshing: boolean;
  onRefresh: (syncChain?: boolean) => Promise<void>;
  onOpenCollect: () => void;
  onOpenRules: () => void;
  onOpenCredit: () => void;
}) {
  const { t } = useI18n();
  const [selectedReceipt, setSelectedReceipt] = useState<FareActivity | null>(null);
  const [showTillCard, setShowTillCard] = useState(false);
  const [showCashOut, setShowCashOut] = useState(false);

  const { rider, creditHealth } = dashboard;
  const rule = rider.sweepRule;

  const firstName = rider.fullName.split(' ')[0];
  const initials = rider.fullName
    .split(' ')
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('');

  const todaySavedUsd = useMemo(() => {
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    return dashboard.recentActivity
      .filter((a) => new Date(a.createdAt) >= start && a.sweep)
      .reduce((sum, a) => sum + (a.sweep?.usdAmount ?? 0), 0);
  }, [dashboard.recentActivity]);

  // 7-day bars (today is index 6 -> Reflector fill)
  const sevenDayBars = useMemo(() => {
    const days: Array<{ key: string; label: string; kes: number; isToday: boolean }> = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const key = d.toISOString().slice(0, 10);
      days.push({
        key,
        label: t.days[d.getDay()],
        kes: 0,
        isToday: i === 0,
      });
    }
    for (const item of dashboard.recentActivity) {
      if (item.status !== 'CONFIRMED') continue;
      const dayKey = item.createdAt.slice(0, 10);
      const bucket = days.find((d) => d.key === dayKey);
      if (bucket) bucket.kes += item.amountKes;
    }
    const maxKes = Math.max(100, ...days.map((d) => d.kes));
    return days.map((d) => ({
      ...d,
      pct: Math.max(12, Math.round((d.kes / maxKes) * 100)),
    }));
  }, [dashboard.recentActivity, t.days]);

  const goalPct = Math.min(
    100,
    Math.round((dashboard.vaultBalanceUsd / Math.max(1, goal.targetUsd)) * 100),
  );

  // Map goal title to translated label if using one of the 3 default goals
  const goalDisplayTitle =
    goal.id === 'tyres'
      ? t.goals[0]
      : goal.id === 'school'
      ? t.goals[1]
      : goal.id === 'bike'
      ? t.goals[2]
      : goal.title;

  async function togglePrivacy() {
    const next = !balanceHidden;
    onToggleHidden(next);
    await saveBalanceHidden(next);
  }

  return (
    <View style={styles.root}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => onRefresh(true)}
            tintColor={colors.ink}
          />
        }
      >
        {/* 1. Top Row: 40pt app-icon mark + Auto-save pill + 40pt avatar */}
        <View style={styles.topRow}>
          <CoinPairIcon size={40} />
          <View style={styles.topRight}>
            <TouchableOpacity
              activeOpacity={0.85}
              onPress={onOpenRules}
              style={styles.statusPill}
            >
              <View
                style={[
                  styles.statusDot,
                  { backgroundColor: rule?.enabled ? colors.ink : colors.danger },
                ]}
              />
              <Text style={styles.statusPillText}>
                {rule?.enabled ? `${t.saving} ${rule.percentage}%` : t.paused}
              </Text>
            </TouchableOpacity>
            <View style={styles.avatar}>
              <Text style={styles.avatarText}>{initials || 'PK'}</Text>
            </View>
          </View>
        </View>

        {/* 2. Greeting + Italic Meta */}
        <View>
          <Text style={styles.greeting}>
            {t.hello} {firstName}
          </Text>
          <Text style={styles.meta}>
            {rider.stageName} · {rider.bikePlate}
          </Text>
        </View>

        {/* 3. Dollar Vault Ink Hero Card */}
        <View style={styles.heroCard}>
          <View style={styles.heroTop}>
            <Text style={styles.heroLabel}>{t.vault}</Text>
            <TouchableOpacity
              activeOpacity={0.85}
              onPress={togglePrivacy}
              style={styles.hideBtn}
            >
              <Text style={styles.hideBtnText}>{balanceHidden ? t.show : t.hide}</Text>
            </TouchableOpacity>
          </View>

          <Text style={styles.heroBalance} numberOfLines={1} adjustsFontSizeToFit>
            {balanceHidden ? '$ ••••••' : formatUsd(dashboard.vaultBalanceUsd)}
          </Text>

          <Text style={styles.heroKes}>
            {balanceHidden
              ? '≈ KES ••••••'
              : `≈ ${formatKes(dashboard.vaultBalanceKesApprox)} · 1 USD = KES ${dashboard.fxRateKesPerUsd}`}
          </Text>

          <View style={styles.heroFooter}>
            <View style={styles.heroFootLeft}>
              <View style={styles.reflectorDot} />
              <Text style={styles.heroFootText} numberOfLines={1}>
                {dashboard.onChainUsdBalance !== null
                  ? `Verified · ${formatUsd(dashboard.onChainUsdBalance)} secured`
                  : t.protected}
              </Text>
            </View>
            <TouchableOpacity activeOpacity={0.85} onPress={() => onRefresh(true)}>
              <Text style={styles.refreshText}>{t.refresh}</Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* 4. Quick Actions: 4-col grid, 84h, first tile Reflector */}
        <View style={styles.actionsRow}>
          {[
            { label: t.collect, glyph: '↓', bg: colors.accent, onPress: onOpenCollect },
            { label: t.till, glyph: '▦', bg: colors.surface, onPress: () => setShowTillCard(true) },
            { label: t.autosave, glyph: '%', bg: colors.surface, onPress: onOpenRules },
            { label: t.cashout, glyph: '↗', bg: colors.surface, onPress: () => setShowCashOut(true) },
          ].map((act) => (
            <TouchableOpacity
              key={act.label}
              activeOpacity={0.85}
              onPress={act.onPress}
              style={[styles.actionTile, { backgroundColor: act.bg }]}
            >
              <Text style={styles.actionGlyph}>{act.glyph}</Text>
              <Text style={styles.actionLabel} numberOfLines={2}>
                {act.label}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        {/* 5. Metrics Row */}
        <View style={styles.metricsRow}>
          <Card style={styles.metricCard}>
            <Text style={type.label}>{t.todayFares}</Text>
            <Text style={styles.metricVal} numberOfLines={1} adjustsFontSizeToFit>
              {balanceHidden ? 'KES •••' : formatKes(dashboard.todayEarningsKes)}
            </Text>
            <Text style={styles.metricSub}>
              +{formatUsd(todaySavedUsd)} {t.savedToday}
            </Text>
          </Card>

          <TouchableOpacity style={{ flex: 1 }} activeOpacity={0.85} onPress={onOpenCredit}>
            <Card style={styles.metricCard}>
              <Text style={type.label}>{t.creditHealth}</Text>
              <Text style={styles.metricVal}>{creditHealth.score}</Text>
              <Text style={styles.metricLink}>{creditHealth.tier} ›</Text>
            </Card>
          </TouchableOpacity>
        </View>

        {/* 6. Savings Goal */}
        <TouchableOpacity activeOpacity={0.85} onPress={onOpenRules}>
          <Card>
            <View style={styles.goalTop}>
              <View>
                <Text style={type.label}>{t.goal}</Text>
                <Text style={styles.goalName}>{goalDisplayTitle}</Text>
              </View>
              <Text style={styles.goalPct}>{goalPct}%</Text>
            </View>

            <View style={styles.goalTrack}>
              <View style={[styles.goalFill, { width: `${Math.max(6, goalPct)}%` }]}>
                <View style={styles.goalEndDot} />
              </View>
            </View>

            <View style={styles.goalFooter}>
              <Text style={styles.goalFootText}>
                {balanceHidden ? '$•••' : formatUsd(dashboard.vaultBalanceUsd)} {t.saved}
              </Text>
              <Text style={styles.goalFootText}>
                {t.target} {formatUsd(goal.targetUsd)}
              </Text>
            </View>
          </Card>
        </TouchableOpacity>

        {/* 7. This Week (7 bars, today's bar Reflector) */}
        <Card>
          <View style={styles.weekHeader}>
            <Text style={styles.weekTitle}>{t.week}</Text>
            <Text style={styles.weekTotal}>
              {balanceHidden ? 'KES •••' : formatKes(dashboard.totalEarningsKes)} {t.total}
            </Text>
          </View>
          <View style={styles.barsWrap}>
            {sevenDayBars.map((bar) => (
              <View key={bar.key} style={styles.barCol}>
                <View style={styles.barArea}>
                  <View
                    style={[
                      styles.bar,
                      {
                        height: `${bar.pct}%`,
                        backgroundColor: bar.isToday ? colors.accent : colors.ink,
                      },
                    ]}
                  />
                </View>
                <Text style={styles.barDay}>{bar.label}</Text>
              </View>
            ))}
          </View>
        </Card>

        {/* 8. Recent Rides */}
        <View style={styles.recentHeader}>
          <Text style={type.section}>{t.recent}</Text>
          <Text style={styles.tapHint}>{t.tapReceipt}</Text>
        </View>

        {dashboard.recentActivity.length === 0 ? (
          <Card style={{ paddingVertical: 22 }}>
            <Text style={type.cardTitle}>No rides recorded yet</Text>
            <Text style={[type.bodySm, { color: colors.inkSecondary, marginTop: 6 }]}>
              Collect your first M-Pesa fare or show your Till card to start saving automatically.
            </Text>
          </Card>
        ) : (
          <Card style={{ paddingVertical: 4, paddingHorizontal: 14 }}>
            {dashboard.recentActivity.slice(0, 10).map((item, idx) => {
              const hasSweep = Boolean(item.sweep);
              return (
                <TouchableOpacity
                  key={item.id}
                  activeOpacity={0.85}
                  onPress={() => setSelectedReceipt(item)}
                  style={[styles.txRow, idx > 0 && styles.txDivider]}
                >
                  <View
                    style={[
                      styles.txIcon,
                      { backgroundColor: hasSweep ? colors.accent : colors.bg },
                    ]}
                  >
                    <Text style={styles.txGlyph}>↓</Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.txTitle}>
                      {item.channel === 'STK_PUSH' ? t.farePrompt : t.fareTill}
                    </Text>
                    <Text style={styles.txSub}>
                      {item.mpesaReceiptNumber} · {formatClock(item.createdAt)}
                    </Text>
                  </View>
                  <View style={{ alignItems: 'flex-end' }}>
                    <Text style={styles.txAmount}>+{formatKes(item.amountKes)}</Text>
                    <Text style={styles.txSaved}>
                      {item.sweep
                        ? `+${formatUsd(item.sweep.usdAmount)} ${t.saved}`
                        : t.noSweep}
                    </Text>
                  </View>
                </TouchableOpacity>
              );
            })}
          </Card>
        )}
      </ScrollView>

      <ReceiptSheet item={selectedReceipt} onClose={() => setSelectedReceipt(null)} />
      <TillCardSheet
        visible={showTillCard}
        rider={rider}
        onClose={() => setShowTillCard(false)}
      />
      <CashOutSheet
        visible={showCashOut}
        dashboard={dashboard}
        onClose={() => setShowCashOut(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  scroll: { paddingHorizontal: 18, paddingTop: 12, paddingBottom: 28, gap: 16 },
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  topRight: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  statusPill: {
    height: 36,
    borderRadius: radius.pill,
    borderWidth: border.control,
    borderColor: colors.ink,
    backgroundColor: colors.surface,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  statusDot: { width: 8, height: 8, borderRadius: 4 },
  statusPillText: { fontFamily: fonts.display, fontSize: 14, color: colors.ink },
  avatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.ink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { fontFamily: fonts.display, fontSize: 16, color: colors.accent },
  greeting: { ...type.greeting, color: colors.ink },
  meta: { ...type.meta, color: colors.inkSecondary, marginTop: 2 },
  heroCard: {
    backgroundColor: colors.ink,
    borderRadius: radius.hero,
    padding: 22,
  },
  heroTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  heroLabel: { fontFamily: fonts.display, fontSize: 16, letterSpacing: 0.7, color: colors.accent },
  hideBtn: {
    borderWidth: 1,
    borderColor: 'rgba(243, 240, 232, 0.35)',
    borderRadius: radius.pill,
    paddingHorizontal: 12,
    paddingVertical: 4,
  },
  hideBtnText: { fontFamily: fonts.serif, fontSize: 12.5, color: colors.inkOnDark },
  heroBalance: { ...type.balance, color: colors.inkOnDark, marginTop: 8 },
  heroKes: { fontFamily: fonts.serif, fontSize: 14, color: colors.inkOnDarkMuted, marginTop: 2 },
  heroFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 18,
    paddingTop: 14,
    borderTopWidth: 1,
    borderTopColor: 'rgba(243, 240, 232, 0.16)',
    gap: 10,
  },
  heroFootLeft: { flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 },
  reflectorDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.accent },
  heroFootText: { fontFamily: fonts.serif, fontSize: 13, color: colors.inkOnDarkMuted, flex: 1 },
  refreshText: {
    fontFamily: fonts.serifMedium,
    fontSize: 13,
    color: colors.inkOnDark,
    textDecorationLine: 'underline',
  },
  actionsRow: { flexDirection: 'row', gap: 8 },
  actionTile: {
    flex: 1,
    height: 84,
    borderRadius: radius.md,
    borderWidth: border.control,
    borderColor: colors.ink,
    padding: 10,
    justifyContent: 'space-between',
  },
  actionGlyph: { fontSize: 18, fontWeight: '600', color: colors.ink },
  actionLabel: { fontFamily: fonts.display, fontSize: 14, lineHeight: 15, color: colors.ink },
  metricsRow: { flexDirection: 'row', gap: 12 },
  metricCard: { flex: 1, padding: 14 },
  metricVal: { ...type.metric, color: colors.ink, marginTop: 6 },
  metricSub: { fontFamily: fonts.serif, fontSize: 12.5, color: colors.inkSecondary, marginTop: 4 },
  metricLink: { fontFamily: fonts.serifSemibold, fontSize: 13, color: colors.ink, marginTop: 4 },
  goalTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
    marginBottom: 12,
  },
  goalName: { fontFamily: fonts.serifMedium, fontSize: 19, color: colors.ink, marginTop: 2 },
  goalPct: { fontFamily: fonts.display, fontSize: 34, lineHeight: 34, color: colors.ink },
  goalTrack: {
    height: 12,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceAlt,
    overflow: 'hidden',
  },
  goalFill: {
    height: '100%',
    backgroundColor: colors.ink,
    borderRadius: radius.pill,
    justifyContent: 'center',
    alignItems: 'flex-end',
    paddingRight: 3,
  },
  goalEndDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.accent },
  goalFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 8,
  },
  goalFootText: { fontFamily: fonts.serif, fontSize: 12.5, color: colors.inkSecondary },
  weekHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'baseline',
    marginBottom: 14,
  },
  weekTitle: { fontFamily: fonts.display, fontSize: 18, color: colors.ink },
  weekTotal: { fontFamily: fonts.serif, fontSize: 13, color: colors.inkSecondary },
  barsWrap: { flexDirection: 'row', gap: 8, height: 110, alignItems: 'flex-end' },
  barCol: { flex: 1, alignItems: 'center', height: '100%' },
  barArea: { flex: 1, width: '100%', justifyContent: 'flex-end' },
  bar: {
    width: '100%',
    borderRadius: 8,
    borderWidth: border.control,
    borderColor: colors.ink,
  },
  barDay: { fontFamily: fonts.serif, fontSize: 11.5, color: colors.inkSecondary, marginTop: 6 },
  recentHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'baseline',
  },
  tapHint: { fontFamily: fonts.serifItalic, fontSize: 13.5, color: colors.inkSecondary },
  txRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    gap: 12,
  },
  txDivider: { borderTopWidth: border.hairline, borderTopColor: colors.divider },
  txIcon: {
    width: 42,
    height: 42,
    borderRadius: 13,
    borderWidth: border.control,
    borderColor: colors.ink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  txGlyph: { fontSize: 18, fontWeight: '600', color: colors.ink },
  txTitle: { fontFamily: fonts.serifSemibold, fontSize: 15, color: colors.ink },
  txSub: { ...type.mono, color: colors.inkSecondary, marginTop: 2 },
  txAmount: {
    fontFamily: fonts.serifSemibold,
    fontSize: 15,
    color: colors.ink,
    fontVariant: ['tabular-nums'],
  },
  txSaved: { fontFamily: fonts.serif, fontSize: 12.5, color: colors.inkSecondary, marginTop: 2 },
});
