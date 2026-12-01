import React, { useState } from 'react';
import {
  Linking,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useI18n } from '../i18n';
import { CoinPairIcon } from './Icons';
import { BottomSheet, Card, Field, Pill, PrimaryButton } from './Ui';
import { border, colors, fonts, radius, type } from '../theme/tokens';
import {
  formatKes,
  formatUsd,
  type FareActivity,
  type Rider,
  type RiderDashboard,
} from '../types/models';

function maskPhone(phone: string): string {
  if (phone.length < 7) return phone;
  return `${phone.slice(0, 4)} ••• ${phone.slice(-3)}`;
}

export function ReceiptSheet({
  item,
  onClose,
}: {
  item: FareActivity | null;
  onClose: () => void;
}) {
  const { t } = useI18n();
  if (!item) return null;
  const sweep = item.sweep;

  async function handleShareReceipt() {
    if (!item) return;
    const text = [
      `PikiPesa · ${t.receiptTitle}`,
      `${t.rReceipt}: ${item.mpesaReceiptNumber}`,
      `${t.received}: +${formatKes(item.amountKes)}`,
      sweep
        ? `${t.rSaved} (${sweep.sweepPercentage}%): ${formatUsd(sweep.usdAmount)} (${formatKes(sweep.sweptKes)})`
        : '100% kept in M-Pesa',
      `${t.rDate}: ${new Date(item.createdAt).toLocaleString()}`,
      sweep?.stellarExplorerUrl ? `${t.proof}: ${sweep.stellarExplorerUrl}` : '',
    ]
      .filter(Boolean)
      .join('\n');
    await Share.share({ message: text });
  }

  return (
    <BottomSheet visible={Boolean(item)} onClose={onClose} title={t.receiptTitle}>
      <ScrollView showsVerticalScrollIndicator={false}>
        <View style={styles.heroAmount}>
          <Text style={styles.heroAmountLabel}>{t.received}</Text>
          <Text style={styles.heroAmountVal}>+{formatKes(item.amountKes)}</Text>
          {sweep ? (
            <Pill
              label={`+${formatUsd(sweep.usdAmount)} ${t.toVault}`}
              tone="accent"
              bordered
            />
          ) : (
            <Pill label="100% kept in M-Pesa" tone="surface" />
          )}
        </View>

        <Card style={{ paddingVertical: 4, paddingHorizontal: 16 }}>
          <Row label={t.rReceipt} value={item.mpesaReceiptNumber} mono first />
          <Row
            label={t.rMethod}
            value={item.channel === 'STK_PUSH' ? t.mpesaPrompt : 'Till · Paybill'}
          />
          <Row label={t.rPassenger} value={maskPhone(item.payerPhone)} />
          <Row label={t.rDate} value={new Date(item.createdAt).toLocaleString()} />
          {sweep ? (
            <>
              <Row
                label={`${t.rSaved} (${sweep.sweepPercentage}%)`}
                value={formatUsd(sweep.usdAmount)}
              />
              <Row label={t.rRate} value={`1 USD = KES ${sweep.fxRateKesPerUsd}`} />
              <Row label={t.rStatus} value={t.rStatusVal} />
            </>
          ) : null}
        </Card>

        <View style={{ gap: 12, marginTop: 16 }}>
          <PrimaryButton title={t.shareReceipt} onPress={handleShareReceipt} />
          {sweep?.stellarExplorerUrl ? (
            <TouchableOpacity
              activeOpacity={0.85}
              onPress={() => Linking.openURL(sweep.stellarExplorerUrl!)}
              style={styles.proofBtn}
            >
              <Text style={styles.proofLink}>{t.proof} ↗</Text>
            </TouchableOpacity>
          ) : null}
        </View>
      </ScrollView>
    </BottomSheet>
  );
}

/**
 * Reusable high-fidelity Reflector Till Card + numbered how-to steps
 * Used both inline on Collect Fare (Till card tab) and in TillCardSheet.
 */
export function TillCardContent({ rider }: { rider: Rider }) {
  const { t } = useI18n();

  async function handleShare() {
    await Share.share({
      message: `Pay my boda fare via M-Pesa:\nPaybill: 600984\nAccount Number: ${rider.mpesaTillRef}\nRider: ${rider.fullName} (${rider.bikePlate})`,
    });
  }

  return (
    <View style={{ gap: 16 }}>
      <View style={styles.tillSticker}>
        <View style={styles.tillHeader}>
          <Text style={styles.tillEyebrow}>LIPA NA M-PESA · PIKIPESA</Text>
          <CoinPairIcon size={32} />
        </View>
        <Text style={styles.tillName}>{rider.fullName}</Text>
        <Text style={styles.tillMeta}>
          {rider.stageName} · {rider.bikePlate}
        </Text>

        <View style={styles.tillBoxes}>
          <View style={styles.tillBox}>
            <Text style={styles.tillBoxLabel}>PAYBILL</Text>
            <Text style={styles.tillBoxVal}>600984</Text>
          </View>
          <View style={styles.tillBox}>
            <Text style={styles.tillBoxLabel}>{t.accountNo}</Text>
            <Text style={styles.tillBoxVal} numberOfLines={1} adjustsFontSizeToFit>
              {rider.mpesaTillRef}
            </Text>
          </View>
        </View>
      </View>

      <Card style={{ paddingVertical: 6 }}>
        {t.howTo.map((stepText, idx) => (
          <View key={idx} style={[styles.howRow, idx > 0 && styles.howDivider]}>
            <Text style={styles.howNum}>0{idx + 1}</Text>
            <Text style={styles.howText}>{stepText}</Text>
          </View>
        ))}
      </Card>

      <PrimaryButton title={t.shareTill} onPress={handleShare} />
    </View>
  );
}

export function TillCardSheet({
  visible,
  rider,
  onClose,
}: {
  visible: boolean;
  rider: Rider;
  onClose: () => void;
}) {
  const { t } = useI18n();
  return (
    <BottomSheet visible={visible} onClose={onClose} title={t.tillTitle}>
      <ScrollView showsVerticalScrollIndicator={false}>
        <TillCardContent rider={rider} />
      </ScrollView>
    </BottomSheet>
  );
}

export function CashOutSheet({
  visible,
  dashboard,
  onClose,
}: {
  visible: boolean;
  dashboard: RiderDashboard;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const [usdInput, setUsdInput] = useState(
    dashboard.vaultBalanceUsd > 0 ? dashboard.vaultBalanceUsd.toFixed(2) : '5.00',
  );
  const [submitted, setSubmitted] = useState(false);

  const amountUsd = Math.max(0, Number(usdInput) || 0);
  const exceeds = amountUsd > dashboard.vaultBalanceUsd;
  const kesPayout = Math.round(amountUsd * dashboard.fxRateKesPerUsd);

  return (
    <BottomSheet
      visible={visible}
      onClose={() => {
        setSubmitted(false);
        onClose();
      }}
      title={t.cashout}
    >
      {submitted ? (
        <View style={{ gap: 14 }}>
          <Card style={{ backgroundColor: colors.accentSoft, borderColor: colors.ink }}>
            <Text style={styles.quoteTitle}>Cash-out quote ready</Text>
            <Text style={styles.quoteBody}>
              Estimated payout of {formatKes(kesPayout)} ({formatUsd(amountUsd)}) to{' '}
              {dashboard.rider.phoneNumber}. Direct M-Pesa B2C payout activates once live
              disbursement credentials are configured.
            </Text>
          </Card>
          <PrimaryButton
            title="Done"
            onPress={() => {
              setSubmitted(false);
              onClose();
            }}
          />
        </View>
      ) : (
        <View>
          <Card style={{ marginBottom: 14 }}>
            <View style={styles.availRow}>
              <Text style={type.label}>{t.vault}</Text>
              <Text style={styles.availVal}>{formatUsd(dashboard.vaultBalanceUsd)}</Text>
            </View>
          </Card>

          <Field
            label="AMOUNT TO WITHDRAW (USD)"
            keyboardType="decimal-pad"
            value={usdInput}
            onChangeText={setUsdInput}
            placeholder="0.00"
            error={
              exceeds
                ? `Exceeds available balance (${formatUsd(dashboard.vaultBalanceUsd)})`
                : null
            }
          />

          <View style={styles.payoutBox}>
            <Text style={type.label}>TO M-PESA ({dashboard.rider.phoneNumber})</Text>
            <Text style={styles.payoutVal}>{formatKes(kesPayout)}</Text>
            <Text style={styles.payoutRate}>
              1 USD = KES {dashboard.fxRateKesPerUsd}
            </Text>
          </View>

          <PrimaryButton
            title={`${t.cashout} · ${formatKes(kesPayout)}`}
            disabled={amountUsd <= 0 || exceeds}
            onPress={() => setSubmitted(true)}
            style={{ marginTop: 14 }}
          />
        </View>
      )}
    </BottomSheet>
  );
}

function Row({
  label,
  value,
  mono,
  first,
}: {
  label: string;
  value: string;
  mono?: boolean;
  first?: boolean;
}) {
  return (
    <View style={[styles.row, !first && styles.rowDivider]}>
      <Text style={styles.rowLabel}>{label}</Text>
      <Text style={[styles.rowVal, mono && type.mono]}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  heroAmount: {
    alignItems: 'center',
    paddingVertical: 14,
    marginBottom: 12,
  },
  heroAmountLabel: {
    fontFamily: fonts.serif,
    fontSize: 14,
    color: colors.inkSecondary,
  },
  heroAmountVal: {
    ...type.amountLg,
    color: colors.ink,
    marginVertical: 4,
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 12,
    gap: 12,
  },
  rowDivider: {
    borderTopWidth: border.hairline,
    borderTopColor: colors.divider,
  },
  rowLabel: {
    fontFamily: fonts.serif,
    fontSize: 14,
    color: colors.inkSecondary,
  },
  rowVal: {
    fontFamily: fonts.serifMedium,
    fontSize: 14,
    color: colors.ink,
    flexShrink: 1,
    textAlign: 'right',
  },
  proofBtn: {
    alignItems: 'center',
    paddingVertical: 8,
  },
  proofLink: {
    fontFamily: fonts.serifMedium,
    fontSize: 14.5,
    color: colors.ink,
    textDecorationLine: 'underline',
  },
  tillSticker: {
    backgroundColor: colors.accent,
    borderWidth: 3,
    borderColor: colors.ink,
    borderRadius: 22,
    padding: 18,
  },
  tillHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  tillEyebrow: {
    fontFamily: fonts.display,
    fontSize: 14,
    letterSpacing: 0.6,
    color: colors.ink,
  },
  tillName: {
    fontFamily: fonts.serifMedium,
    fontSize: 22,
    color: colors.ink,
  },
  tillMeta: {
    ...type.meta,
    color: colors.inkSecondary,
    marginTop: 2,
    marginBottom: 16,
  },
  tillBoxes: {
    flexDirection: 'row',
    gap: 10,
  },
  tillBox: {
    flex: 1,
    backgroundColor: colors.ink,
    borderRadius: radius.sm,
    paddingVertical: 12,
    paddingHorizontal: 12,
  },
  tillBoxLabel: {
    fontFamily: fonts.display,
    fontSize: 12,
    letterSpacing: 0.6,
    color: colors.accent,
  },
  tillBoxVal: {
    fontFamily: fonts.display,
    fontSize: 30,
    color: colors.inkOnDark,
    marginTop: 2,
  },
  howRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingVertical: 12,
    gap: 12,
  },
  howDivider: {
    borderTopWidth: border.hairline,
    borderTopColor: colors.divider,
  },
  howNum: {
    fontFamily: fonts.display,
    fontSize: 20,
    color: colors.ink,
    width: 24,
  },
  howText: {
    flex: 1,
    ...type.bodySm,
    color: colors.inkBody,
  },
  availRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  availVal: {
    fontFamily: fonts.serifMedium,
    fontSize: 20,
    color: colors.ink,
  },
  payoutBox: {
    backgroundColor: colors.accentSoft,
    borderWidth: border.control,
    borderColor: colors.ink,
    borderRadius: radius.md,
    padding: 16,
    alignItems: 'center',
  },
  payoutVal: {
    fontFamily: fonts.serifMedium,
    fontSize: 34,
    letterSpacing: -0.8,
    color: colors.ink,
    marginVertical: 4,
  },
  payoutRate: {
    fontFamily: fonts.serifItalic,
    fontSize: 13,
    color: colors.inkSecondary,
  },
  quoteTitle: {
    fontFamily: fonts.display,
    fontSize: 22,
    color: colors.ink,
    marginBottom: 6,
  },
  quoteBody: {
    ...type.bodySm,
    color: colors.inkBody,
  },
});
