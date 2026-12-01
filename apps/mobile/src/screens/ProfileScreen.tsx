import React, { useState } from 'react';
import {
  Linking,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { api, getApiBaseUrl, setApiBaseUrl } from '../api/client';
import { PinPad } from '../components/PinPad';
import {
  BottomSheet,
  Card,
  Field,
  Pill,
  PrimaryButton,
  SegmentedControl,
} from '../components/Ui';
import { useI18n } from '../i18n';
import { saveRiderPin } from '../storage/preferences';
import { border, colors, fonts, radius, type } from '../theme/tokens';
import {
  formatKes,
  formatUsd,
  type NotificationItem,
  type PilotEvidence,
  type RiderDashboard,
} from '../types/models';

export function ProfileScreen({
  dashboard,
  onRefresh,
  onLogout,
}: {
  dashboard: RiderDashboard;
  onRefresh: (syncChain?: boolean) => Promise<void>;
  onLogout: () => void;
}) {
  const { lang, t, setLanguage } = useI18n();
  const { rider } = dashboard;

  const [showPinSheet, setShowPinSheet] = useState(false);
  const [newPin, setNewPin] = useState('');
  const [pinSavedMsg, setPinSavedMsg] = useState<string | null>(null);

  const [showPilotTools, setShowPilotTools] = useState(false);
  const [pilotTab, setPilotTab] = useState<'demo' | 'ussd' | 'evidence'>('demo');
  const [simLoading, setSimLoading] = useState(false);
  const [simFeedback, setSimFeedback] = useState<string | null>(null);

  const [ussdText, setUssdText] = useState('');
  const [ussdReply, setUssdReply] = useState<string | null>(null);
  const [smsLogs, setSmsLogs] = useState<NotificationItem[]>([]);
  const [evidence, setEvidence] = useState<PilotEvidence | null>(null);
  const [serverUrl, setServerUrl] = useState(getApiBaseUrl());

  const initials = rider.fullName
    .split(' ')
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('');

  async function openPilotDrawer() {
    setShowPilotTools(true);
    setServerUrl(getApiBaseUrl());
    api
      .getNotifications(rider.id)
      .then((res) => setSmsLogs(res.notifications))
      .catch(() => {});
    api
      .getPilotEvidence()
      .then((res) => setEvidence(res))
      .catch(() => {});
  }

  async function handlePinInput(next: string) {
    setNewPin(next);
    if (next.length === 4) {
      await saveRiderPin(rider.id, next);
      setNewPin('');
      setShowPinSheet(false);
      setPinSavedMsg('PIN updated.');
    }
  }

  async function handleSimulateFare(amountKes: number) {
    setSimLoading(true);
    setSimFeedback(null);
    try {
      const res = await api.simulateC2BFare({
        riderId: rider.id,
        amountKes,
        customerPhone: '254711223344',
      });
      setSimFeedback(
        `M-Pesa ${res.fare.mpesaReceiptNumber} (${formatKes(amountKes)}) → ${formatUsd(
          res.settlement?.usdAmount ?? 0,
        )} settled.`,
      );
      await onRefresh(true);
      api.getPilotEvidence().then(setEvidence).catch(() => {});
      api
        .getNotifications(rider.id)
        .then((n) => setSmsLogs(n.notifications))
        .catch(() => {});
    } catch (err) {
      setSimFeedback(err instanceof Error ? err.message : 'Simulation failed');
    } finally {
      setSimLoading(false);
    }
  }

  async function handleUssd(inputVal: string) {
    try {
      const reply = await api.sendUssd(rider.phoneNumber, inputVal);
      setUssdReply(reply);
      setUssdText(inputVal);
    } catch (err) {
      setUssdReply(err instanceof Error ? err.message : 'USSD error');
    }
  }

  return (
    <View style={styles.root}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <Text style={styles.title}>{t.profileTitle}</Text>

        {pinSavedMsg ? (
          <View style={styles.toast}>
            <Text style={styles.toastText}>{pinSavedMsg}</Text>
          </View>
        ) : null}

        {/* Identity Card */}
        <Card>
          <View style={styles.idHeader}>
            <View style={styles.avatar}>
              <Text style={styles.avatarText}>{initials || 'PK'}</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.name}>{rider.fullName}</Text>
              <Text style={styles.phone}>{rider.phoneNumber}</Text>
              <View style={{ marginTop: 6 }}>
                <Pill label={`✓ ${t.kyc}`} tone="accent" />
              </View>
            </View>
          </View>

          <View style={styles.infoList}>
            <InfoRow label={t.plate} value={rider.bikePlate} />
            <InfoRow label={t.stage} value={rider.stageName} />
            <InfoRow label={t.tillRef} value={rider.mpesaTillRef} />
            <InfoRow label={t.nid} value={rider.nationalIdMasked} />
          </View>
        </Card>

        {/* USSD Card (Ink) — tap opens dialer */}
        <TouchableOpacity
          activeOpacity={0.85}
          onPress={() => Linking.openURL('tel:*384*745%23')}
          style={styles.ussdCard}
        >
          <Text style={styles.ussdEyebrow}>{t.noData}</Text>
          <Text style={styles.ussdDial}>{t.dial}</Text>
        </TouchableOpacity>

        {/* Settings Card: Language + Change PIN + Pilot Tools */}
        <Card style={{ gap: 12 }}>
          <View style={{ gap: 8 }}>
            <Text style={type.label}>{t.language}</Text>
            <SegmentedControl
              value={lang}
              onChange={setLanguage}
              activeTextColor={colors.accent}
              options={[
                { value: 'en', label: 'English' },
                { value: 'sw', label: 'Kiswahili' },
              ]}
            />
          </View>

          <TouchableOpacity
            activeOpacity={0.85}
            onPress={() => {
              setNewPin('');
              setShowPinSheet(true);
            }}
            style={styles.settingRow}
          >
            <Text style={styles.settingText}>{t.changePin}</Text>
            <Text style={styles.chevron}>›</Text>
          </TouchableOpacity>

          <TouchableOpacity
            activeOpacity={0.85}
            onPress={openPilotDrawer}
            style={styles.settingRow}
          >
            <Text style={styles.settingText}>{t.pilot}</Text>
            <Text style={styles.chevron}>›</Text>
          </TouchableOpacity>
        </Card>

        <PrimaryButton title={t.signOut} variant="danger" onPress={onLogout} />
      </ScrollView>

      {/* Change PIN Sheet */}
      <BottomSheet
        visible={showPinSheet}
        onClose={() => setShowPinSheet(false)}
        title={t.changePin}
      >
        <View style={{ alignItems: 'center', paddingVertical: 8 }}>
          <Text style={[type.bodySm, { color: colors.inkSecondary, marginBottom: 8 }]}>
            {t.pinSub}
          </Text>
          <PinPad pin={newPin} onChange={handlePinInput} light />
        </View>
      </BottomSheet>

      {/* Pilot & Ambassador Tools Sheet */}
      <BottomSheet
        visible={showPilotTools}
        onClose={() => setShowPilotTools(false)}
        title={t.pilot}
      >
        <ScrollView style={{ maxHeight: 480 }} showsVerticalScrollIndicator={false}>
          <View style={{ marginBottom: 14 }}>
            <SegmentedControl
              value={pilotTab}
              onChange={setPilotTab}
              activeTextColor={colors.accent}
              options={[
                { value: 'demo', label: 'Sandbox' },
                { value: 'ussd', label: 'USSD' },
                { value: 'evidence', label: 'Evidence' },
              ]}
            />
          </View>

          {pilotTab === 'demo' ? (
            <View style={{ gap: 10 }}>
              <Text style={[type.bodySm, { color: colors.inkSecondary }]}>
                Trigger a sandbox M-Pesa C2B fare to test auto-sweep & on-chain USD settlement.
              </Text>
              {simFeedback ? (
                <View style={styles.toast}>
                  <Text style={styles.toastText}>{simFeedback}</Text>
                </View>
              ) : null}
              <PrimaryButton
                title="Simulate C2B · KES 150"
                variant="secondary"
                loading={simLoading}
                onPress={() => handleSimulateFare(150)}
              />
              <PrimaryButton
                title="Simulate C2B · KES 500"
                compact
                loading={simLoading}
                onPress={() => handleSimulateFare(500)}
              />
              <View style={{ marginTop: 8 }}>
                <Field
                  label="API SERVER URL"
                  value={serverUrl}
                  onChangeText={setServerUrl}
                  autoCapitalize="none"
                  autoCorrect={false}
                />
                <PrimaryButton
                  title="Update server URL"
                  variant="secondary"
                  onPress={async () => {
                    await setApiBaseUrl(serverUrl);
                    setSimFeedback(`Server set to ${getApiBaseUrl()}`);
                  }}
                />
              </View>
            </View>
          ) : null}

          {pilotTab === 'ussd' ? (
            <View style={{ gap: 10 }}>
              <View style={styles.ussdQuick}>
                {[
                  { label: 'Root', val: '' },
                  { label: '1. Bal', val: '1' },
                  { label: '2. Fares', val: '2' },
                  { label: '4. Credit', val: '4' },
                ].map((b) => (
                  <TouchableOpacity
                    key={b.label}
                    onPress={() => handleUssd(b.val)}
                    style={styles.ussdChip}
                  >
                    <Text style={styles.ussdChipText}>{b.label}</Text>
                  </TouchableOpacity>
                ))}
              </View>
              <Field
                label="USSD INPUT"
                value={ussdText}
                onChangeText={setUssdText}
                placeholder="Empty for root menu"
              />
              <PrimaryButton
                title="Send USSD"
                variant="secondary"
                onPress={() => handleUssd(ussdText)}
              />
              {ussdReply ? (
                <View style={styles.ussdOut}>
                  <Text style={styles.ussdOutText}>{ussdReply}</Text>
                </View>
              ) : null}
              {smsLogs
                .filter((n) => n.channel === 'SMS')
                .slice(0, 4)
                .map((s) => (
                  <Card key={s.id} style={{ padding: 12 }}>
                    <Text style={type.bodySm}>{s.message}</Text>
                  </Card>
                ))}
            </View>
          ) : null}

          {pilotTab === 'evidence' ? (
            <View style={{ gap: 10 }}>
              {evidence ? (
                <>
                  <View style={{ flexDirection: 'row', gap: 8 }}>
                    <Card style={{ flex: 1, padding: 12 }}>
                      <Text style={type.label}>RIDERS</Text>
                      <Text style={styles.evNum}>{evidence.summary.ridersCount}</Text>
                    </Card>
                    <Card style={{ flex: 1, padding: 12 }}>
                      <Text style={type.label}>FARES</Text>
                      <Text style={styles.evNum}>{evidence.summary.totalConfirmedFares}</Text>
                    </Card>
                    <Card style={{ flex: 1, padding: 12 }}>
                      <Text style={type.label}>USD</Text>
                      <Text style={styles.evNum}>{formatUsd(evidence.summary.totalVaultUsd)}</Text>
                    </Card>
                  </View>
                  <Card style={{ paddingVertical: 4 }}>
                    {evidence.anonymizedLedger.slice(0, 8).map((row, idx) => (
                      <View
                        key={row.mpesaReceiptNumber}
                        style={[styles.evRow, idx > 0 && styles.evDiv]}
                      >
                        <View style={{ flex: 1 }}>
                          <Text style={styles.evTitle}>
                            {row.riderAlias} · {row.mpesaReceiptNumber}
                          </Text>
                          <Text style={styles.evSub}>
                            {formatKes(row.amountKes)} →{' '}
                            {row.usdSettled ? formatUsd(row.usdSettled) : '$0.00'}
                          </Text>
                        </View>
                        {row.stellarExplorerUrl ? (
                          <TouchableOpacity onPress={() => Linking.openURL(row.stellarExplorerUrl!)}>
                            <Text style={styles.evLink}>Proof ↗</Text>
                          </TouchableOpacity>
                        ) : null}
                      </View>
                    ))}
                  </Card>
                </>
              ) : (
                <Text style={type.bodySm}>Loading evidence…</Text>
              )}
            </View>
          ) : null}
        </ScrollView>
      </BottomSheet>
    </View>
  );
}

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.infoRow}>
      <Text style={styles.infoLabel}>{label}</Text>
      <Text style={styles.infoVal}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  scroll: { paddingHorizontal: 18, paddingTop: 14, paddingBottom: 32, gap: 14 },
  title: { ...type.screenTitle, color: colors.ink },
  toast: {
    backgroundColor: colors.accentSoft,
    borderWidth: border.control,
    borderColor: colors.ink,
    borderRadius: radius.sm,
    padding: 12,
  },
  toastText: { fontFamily: fonts.serifMedium, fontSize: 13.5, color: colors.ink },
  idHeader: { flexDirection: 'row', alignItems: 'center', gap: 14, marginBottom: 14 },
  avatar: {
    width: 58,
    height: 58,
    borderRadius: 29,
    backgroundColor: colors.ink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { fontFamily: fonts.display, fontSize: 22, color: colors.accent },
  name: { fontFamily: fonts.serifMedium, fontSize: 21, color: colors.ink },
  phone: { fontFamily: fonts.serif, fontSize: 14, color: colors.inkSecondary, marginTop: 1 },
  infoList: {
    borderTopWidth: border.hairline,
    borderTopColor: colors.divider,
    paddingTop: 6,
  },
  infoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 11,
    borderTopWidth: border.hairline,
    borderTopColor: colors.divider,
  },
  infoLabel: { fontFamily: fonts.serif, fontSize: 14, color: colors.inkSecondary },
  infoVal: { fontFamily: fonts.serifMedium, fontSize: 14, color: colors.ink },
  ussdCard: {
    backgroundColor: colors.ink,
    borderRadius: radius.xl,
    padding: 20,
  },
  ussdEyebrow: {
    fontFamily: fonts.display,
    fontSize: 13,
    letterSpacing: 0.65,
    color: colors.accent,
  },
  ussdDial: {
    fontFamily: fonts.display,
    fontSize: 28,
    color: colors.inkOnDark,
    marginTop: 4,
  },
  settingRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: 13,
    paddingBottom: 2,
    borderTopWidth: border.hairline,
    borderTopColor: colors.divider,
  },
  settingText: { fontFamily: fonts.serifMedium, fontSize: 16, color: colors.ink },
  chevron: { fontSize: 22, color: colors.inkSecondary },
  ussdQuick: { flexDirection: 'row', gap: 6 },
  ussdChip: {
    flex: 1,
    height: 36,
    borderRadius: radius.pill,
    borderWidth: border.control,
    borderColor: colors.ink,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ussdChipText: { fontFamily: fonts.serifMedium, fontSize: 12, color: colors.ink },
  ussdOut: { backgroundColor: colors.ink, borderRadius: radius.sm, padding: 12 },
  ussdOutText: { ...type.mono, color: colors.accent, lineHeight: 18 },
  evNum: { fontFamily: fonts.serifMedium, fontSize: 18, color: colors.ink, marginTop: 4 },
  evRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 10 },
  evDiv: { borderTopWidth: border.hairline, borderTopColor: colors.divider },
  evTitle: { fontFamily: fonts.serifMedium, fontSize: 13.5, color: colors.ink },
  evSub: { fontFamily: fonts.serif, fontSize: 12.5, color: colors.inkSecondary, marginTop: 2 },
  evLink: {
    fontFamily: fonts.serifMedium,
    fontSize: 13,
    color: colors.ink,
    textDecorationLine: 'underline',
  },
});
