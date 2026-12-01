import React, { useEffect, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { api, getApiBaseUrl, setApiBaseUrl } from '../api/client';
import { CoinPairMark, LogoLockup } from '../components/Icons';
import { PinPad } from '../components/PinPad';
import {
  BottomSheet,
  Card,
  Field,
  Pill,
  PlateField,
  PrimaryButton,
} from '../components/Ui';
import {
  generateStellarKeypair,
  saveLocalVaultSecret,
  signUnsignedStellarTxXdr,
} from '../crypto/stellarVault';
import { useI18n } from '../i18n';
import { DEFAULT_GOALS, saveRiderGoal, saveRiderPin } from '../storage/preferences';
import { border, colors, fonts, radius, type } from '../theme/tokens';
import type { Rider } from '../types/models';

const NAIROBI_STAGES = [
  'Kangemi Stage',
  'Westlands Roundabout',
  'Kasarani Equity',
  'Kilimani Yaya',
  'CBD Railways',
  'Kawangware Stage',
];

const PLAN_PCTS = [5, 10, 15] as const;

type Step = 'welcome' | 'login' | 'kyc' | 'savings' | 'pin';

export function OnboardingScreen({
  onComplete,
  onStepChange,
}: {
  onComplete: (rider: Rider) => void;
  onStepChange?: (step: Step) => void;
}) {
  const { t } = useI18n();
  const [step, setStep] = useState<Step>('welcome');
  const [fullName, setFullName] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [nationalId, setNationalId] = useState('');
  const [bikePlate, setBikePlate] = useState('');
  const [stageName, setStageName] = useState(NAIROBI_STAGES[0]);
  const [stageSheet, setStageSheet] = useState(false);

  const [sweepPercentage, setSweepPercentage] = useState<number>(10);
  const [fxRate, setFxRate] = useState(129.5);
  const [pin, setPin] = useState('');

  const [loginPhone, setLoginPhone] = useState('');
  const [loading, setLoading] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Subtle 5-tap hidden API Server setting
  const [tapCount, setTapCount] = useState(0);
  const [serverModal, setServerModal] = useState(false);
  const [apiUrlInput, setApiUrlInput] = useState(getApiBaseUrl());

  useEffect(() => {
    onStepChange?.(step);
  }, [step, onStepChange]);

  useEffect(() => {
    api
      .health()
      .then((h) => {
        if (h?.fxRateKesPerUsd) setFxRate(h.fxRateKesPerUsd);
      })
      .catch(() => {});
  }, []);

  function handleVersionTap() {
    const next = tapCount + 1;
    if (next >= 5) {
      setTapCount(0);
      setApiUrlInput(getApiBaseUrl());
      setServerModal(true);
    } else {
      setTapCount(next);
    }
  }

  function normalizeInputPhone(raw: string): string {
    const clean = raw.trim();
    if (clean.startsWith('0') || clean.startsWith('254') || clean.startsWith('+254')) {
      return clean;
    }
    return `254${clean}`;
  }

  function proceedToPlan() {
    setError(null);
    if (!fullName.trim() || !phoneNumber.trim() || !nationalId.trim() || !bikePlate.trim()) {
      setError('Fill in your name, M-Pesa phone, National ID, and number plate.');
      return;
    }
    setStep('savings');
  }

  async function finishRegistration(finalPin: string) {
    setError(null);
    setLoading(true);
    try {
      setStatusMsg('Creating your Dollar Vault…');
      const keypair = generateStellarKeypair();
      await saveLocalVaultSecret(keypair.publicKey, keypair.secretKey);

      setStatusMsg('Verifying profile & M-Pesa Till…');
      const { rider } = await api.onboardRider({
        fullName: fullName.trim(),
        phoneNumber: normalizeInputPhone(phoneNumber),
        nationalId: nationalId.trim(),
        bikePlate: bikePlate.trim(),
        stageName: stageName.trim() || 'Kangemi Stage',
        sweepPercentage,
        stellarPublicKey: keypair.publicKey,
      });

      await saveRiderPin(rider.id, finalPin);
      await saveRiderGoal(rider.id, DEFAULT_GOALS[0]);

      try {
        setStatusMsg('Activating automatic settlement…');
        const trust = await api.getTrustlineXdr(rider.id);
        if (!trust.alreadyActive && trust.xdr) {
          const signedXdr = signUnsignedStellarTxXdr(
            trust.xdr,
            trust.networkPassphrase,
            keypair.secretKey,
          );
          await api.submitSignedTrustline(rider.id, signedXdr);
          rider.trustlineActive = true;
          rider.vaultFunded = true;
        }
      } catch {
        // Non-blocking: claimable balance fallback stays active
      }

      onComplete(rider);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to complete registration');
      setPin('');
    } finally {
      setLoading(false);
      setStatusMsg(null);
    }
  }

  async function handleLogin() {
    setError(null);
    if (!loginPhone.trim()) {
      setError('Enter your registered M-Pesa phone number.');
      return;
    }
    setLoading(true);
    try {
      const { rider } = await api.findRiderByPhone(normalizeInputPhone(loginPhone));
      onComplete(rider);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No account found for that number');
    } finally {
      setLoading(false);
    }
  }

  function handlePinChange(next: string) {
    setPin(next);
    setError(null);
    if (next.length === 4 && !loading) {
      finishRegistration(next);
    }
  }

  // 1. Welcome Screen (Full Reflector background)
  if (step === 'welcome') {
    return (
      <View style={styles.welcomeRoot}>
        <ScrollView contentContainerStyle={styles.welcomeScroll}>
          <View style={{ gap: 18 }}>
            <LogoLockup iconSize={40} />

            <Text style={styles.welcomeHead}>{t.welcomeHead}</Text>

            {/* 200h photo placeholder slot (radius 24, 1.5 ink border) */}
            <View style={styles.photoSlot}>
              <View style={styles.photoSky} />
              <View style={styles.photoHorizon} />
              <View style={styles.photoBadge}>
                <CoinPairMark width={84} />
              </View>
              <Text style={styles.photoCaption}>Nairobi Stage · Early Light</Text>
            </View>

            <Text style={styles.welcomeBody}>{t.welcomeBody}</Text>
          </View>

          <View style={styles.welcomeActions}>
            <PrimaryButton
              title={t.getStarted}
              onPress={() => {
                setError(null);
                setStep('kyc');
              }}
            />
            <PrimaryButton
              title={t.haveAccount}
              variant="secondary"
              onPress={() => {
                setError(null);
                setStep('login');
              }}
            />
            <TouchableOpacity
              activeOpacity={1}
              onPress={handleVersionTap}
              style={styles.welcomeFooter}
            >
              <Text style={styles.welcomeFooterText}>
                PikiPesa Kenya · v1.0 · M-Pesa rails
              </Text>
            </TouchableOpacity>
          </View>
        </ScrollView>

        <BottomSheet
          visible={serverModal}
          onClose={() => setServerModal(false)}
          title="API Server"
        >
          <Field
            label="BACKEND BASE URL"
            value={apiUrlInput}
            onChangeText={setApiUrlInput}
            autoCapitalize="none"
            autoCorrect={false}
          />
          <PrimaryButton
            title="Save URL"
            onPress={async () => {
              await setApiBaseUrl(apiUrlInput);
              setServerModal(false);
            }}
          />
        </BottomSheet>
      </View>
    );
  }

  // PIN creation step (Road Ink bg)
  if (step === 'pin') {
    return (
      <View style={styles.pinRoot}>
        <View style={styles.pinTopBar}>
          <TouchableOpacity
            onPress={() => setStep('savings')}
            style={styles.backCircleDark}
          >
            <Text style={{ color: colors.inkOnDark, fontSize: 18 }}>←</Text>
          </TouchableOpacity>
        </View>

        <View style={{ alignItems: 'center' }}>
          <CoinPairMark width={120} />
          <Text style={styles.pinTitle}>Create your 4-digit PIN</Text>
          <Text style={styles.pinSub}>{statusMsg || t.pinSub}</Text>
        </View>

        <PinPad pin={pin} onChange={handlePinChange} error={error} />
        <View style={{ height: 16 }} />
      </View>
    );
  }

  const barsDone = step === 'kyc' ? 2 : step === 'savings' ? 3 : 0;

  return (
    <KeyboardAvoidingView
      style={styles.paperRoot}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView contentContainerStyle={styles.paperScroll} keyboardShouldPersistTaps="handled">
        {/* Header: 44pt circular back button + 3-segment progress */}
        <View style={styles.stepHeader}>
          <TouchableOpacity
            activeOpacity={0.85}
            onPress={() => {
              setError(null);
              if (step === 'login' || step === 'kyc') setStep('welcome');
              if (step === 'savings') setStep('kyc');
            }}
            style={styles.backCircle}
          >
            <Text style={styles.backArrow}>←</Text>
          </TouchableOpacity>

          {barsDone > 0 ? (
            <View style={styles.progressRow}>
              {[1, 2, 3].map((i) => (
                <View
                  key={i}
                  style={[
                    styles.progressSeg,
                    { backgroundColor: i <= barsDone ? colors.ink : colors.border },
                  ]}
                />
              ))}
            </View>
          ) : null}
        </View>

        {error ? (
          <View style={styles.errorBox}>
            <Text style={styles.errorText}>{error}</Text>
          </View>
        ) : null}

        {step === 'login' ? (
          <View style={{ gap: 14 }}>
            <Text style={type.screenTitle}>{t.haveAccount}</Text>
            <Field
              label={t.phone}
              prefix="+254"
              keyboardType="phone-pad"
              value={loginPhone}
              onChangeText={setLoginPhone}
              placeholder="712 345 678"
            />
            <PrimaryButton title={t.continue} loading={loading} onPress={handleLogin} />
          </View>
        ) : null}

        {/* Step 2 of 3: Rider details (KYC-lite) */}
        {step === 'kyc' ? (
          <View>
            <Text style={styles.eyebrow}>{t.step2}</Text>
            <Text style={[type.screenTitle, { color: colors.ink, marginBottom: 18 }]}>
              {t.aboutTitle}
            </Text>

            <Field
              label={t.fullName}
              placeholder="Brian Ochieng"
              value={fullName}
              onChangeText={setFullName}
            />
            <Field
              label={t.phone}
              prefix="+254"
              placeholder="712 345 678"
              keyboardType="phone-pad"
              value={phoneNumber}
              onChangeText={setPhoneNumber}
            />
            <Field
              label={t.idNo}
              placeholder="34567890"
              keyboardType="number-pad"
              value={nationalId}
              onChangeText={setNationalId}
            />

            {/* 2-column row: Plate field + Stage select */}
            <View style={styles.twoCol}>
              <View style={{ flex: 1 }}>
                <PlateField
                  label={t.plateIn}
                  placeholder="KMGE 412B"
                  value={bikePlate}
                  onChangeText={setBikePlate}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[type.label, { marginBottom: 6 }]}>{t.stageIn}</Text>
                <TouchableOpacity
                  activeOpacity={0.85}
                  onPress={() => setStageSheet(true)}
                  style={styles.stageSelect}
                >
                  <Text style={styles.stageSelectText} numberOfLines={1}>
                    {stageName}
                  </Text>
                  <Text style={styles.caret}>▼</Text>
                </TouchableOpacity>
              </View>
            </View>

            <Text style={styles.privacyNote}>{t.idNote}</Text>

            <PrimaryButton
              title={t.continue}
              onPress={proceedToPlan}
              style={{ marginTop: 18 }}
            />
          </View>
        ) : null}

        {/* Step 3 of 3: Pick your auto-save */}
        {step === 'savings' ? (
          <View>
            <Text style={styles.eyebrow}>{t.step3}</Text>
            <Text style={[type.screenTitle, { color: colors.ink }]}>{t.planTitle}</Text>
            <Text style={[type.body, { color: colors.inkBody, marginTop: 8, marginBottom: 18 }]}>
              {t.planBody}
            </Text>

            <View style={{ gap: 12 }}>
              {PLAN_PCTS.map((pct, idx) => {
                const selected = sweepPercentage === pct;
                const savedUsd = ((500 * pct) / 100 / fxRate).toFixed(2);
                const planName = t.plans[idx][0];
                const isPopular = pct === 10;

                return (
                  <TouchableOpacity
                    key={pct}
                    activeOpacity={0.85}
                    onPress={() => setSweepPercentage(pct)}
                    style={[
                      styles.planCard,
                      selected ? styles.planCardSelected : styles.planCardUnselected,
                    ]}
                  >
                    <View style={styles.planLeft}>
                      <Text
                        style={[
                          styles.planPct,
                          { color: selected ? colors.inkOnDark : colors.ink },
                        ]}
                      >
                        {pct}%
                      </Text>
                      <View style={{ flex: 1 }}>
                        <View style={styles.planNameRow}>
                          <Text
                            style={[
                              styles.planName,
                              { color: selected ? colors.inkOnDark : colors.ink },
                            ]}
                          >
                            {planName}
                          </Text>
                          {isPopular ? <Pill label={t.recommended} tone="accent" /> : null}
                        </View>
                        <Text
                          style={[
                            styles.planEg,
                            { color: selected ? colors.inkOnDarkMuted : colors.inkSecondary },
                          ]}
                        >
                          ${savedUsd} {t.planEg}
                        </Text>
                      </View>
                    </View>

                    <View
                      style={[
                        styles.planRadio,
                        selected && { borderColor: colors.accent, backgroundColor: colors.accent },
                      ]}
                    />
                  </TouchableOpacity>
                );
              })}
            </View>

            <PrimaryButton
              title={t.continuePin}
              onPress={() => {
                setPin('');
                setError(null);
                setStep('pin');
              }}
              style={{ marginTop: 22 }}
            />
          </View>
        ) : null}
      </ScrollView>

      {/* Stage Selector Bottom Sheet */}
      <BottomSheet
        visible={stageSheet}
        onClose={() => setStageSheet(false)}
        title={t.stageIn}
      >
        <Card style={{ paddingVertical: 4 }}>
          {NAIROBI_STAGES.map((st, idx) => (
            <TouchableOpacity
              key={st}
              activeOpacity={0.85}
              onPress={() => {
                setStageName(st);
                setStageSheet(false);
              }}
              style={[styles.stageOption, idx > 0 && styles.stageOptionDiv]}
            >
              <Text style={styles.stageOptionText}>{st}</Text>
              {stageName === st ? <Text style={{ color: colors.ink }}>✓</Text> : null}
            </TouchableOpacity>
          ))}
        </Card>
      </BottomSheet>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  welcomeRoot: { flex: 1, backgroundColor: colors.accent },
  welcomeScroll: {
    flexGrow: 1,
    paddingHorizontal: 24,
    paddingTop: 18,
    paddingBottom: 20,
    justifyContent: 'space-between',
    gap: 20,
  },
  welcomeHead: {
    fontFamily: fonts.display,
    fontSize: 58,
    lineHeight: 53,
    color: colors.ink,
  },
  photoSlot: {
    height: 200,
    borderRadius: radius.xl,
    borderWidth: border.control,
    borderColor: colors.ink,
    backgroundColor: colors.ink,
    overflow: 'hidden',
    justifyContent: 'center',
    alignItems: 'center',
  },
  photoSky: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: '58%',
    backgroundColor: '#2A2823',
  },
  photoHorizon: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: '42%',
    backgroundColor: colors.ink,
  },
  photoBadge: {
    zIndex: 2,
  },
  photoCaption: {
    position: 'absolute',
    bottom: 12,
    left: 14,
    fontFamily: fonts.serifItalic,
    fontSize: 12.5,
    color: colors.inkOnDarkMuted,
  },
  welcomeBody: {
    fontFamily: fonts.serif,
    fontSize: 16,
    lineHeight: 24,
    color: colors.inkBody,
  },
  welcomeActions: { gap: 10 },
  welcomeFooter: { alignItems: 'center', paddingTop: 6 },
  welcomeFooterText: { fontFamily: fonts.serif, fontSize: 12, color: colors.inkSecondary },
  paperRoot: { flex: 1, backgroundColor: colors.bg },
  paperScroll: { paddingHorizontal: 24, paddingTop: 14, paddingBottom: 36 },
  stepHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    marginBottom: 20,
  },
  backCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: border.control,
    borderColor: colors.ink,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
  },
  backArrow: { fontSize: 18, color: colors.ink },
  progressRow: { flex: 1, flexDirection: 'row', gap: 6 },
  progressSeg: { flex: 1, height: 6, borderRadius: 3 },
  eyebrow: {
    fontFamily: fonts.display,
    fontSize: 14,
    letterSpacing: 0.6,
    color: colors.inkSecondary,
    marginBottom: 4,
  },
  twoCol: { flexDirection: 'row', gap: 12 },
  stageSelect: {
    height: 52,
    borderRadius: radius.sm,
    borderWidth: border.control,
    borderColor: colors.ink,
    backgroundColor: colors.surface,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  stageSelectText: { fontFamily: fonts.serif, fontSize: 15.5, color: colors.ink, flex: 1 },
  caret: { fontSize: 11, color: colors.inkSecondary },
  privacyNote: {
    fontFamily: fonts.serifItalic,
    fontSize: 13.5,
    lineHeight: 19,
    color: colors.inkSecondary,
    marginTop: 4,
  },
  planCard: {
    borderRadius: radius.lg,
    borderWidth: border.control,
    borderColor: colors.ink,
    paddingVertical: 16,
    paddingHorizontal: 18,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  planCardSelected: { backgroundColor: colors.ink },
  planCardUnselected: { backgroundColor: colors.surface },
  planLeft: { flexDirection: 'row', alignItems: 'center', gap: 14, flex: 1 },
  planPct: {
    fontFamily: fonts.serifMedium,
    fontSize: 40,
    letterSpacing: -1,
    fontVariant: ['tabular-nums'],
    minWidth: 76,
  },
  planNameRow: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  planName: { fontFamily: fonts.display, fontSize: 20 },
  planEg: { fontFamily: fonts.serif, fontSize: 13, marginTop: 3 },
  planRadio: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: border.control,
    borderColor: colors.ink,
  },
  pinRoot: {
    flex: 1,
    backgroundColor: colors.ink,
    justifyContent: 'space-between',
    paddingHorizontal: 24,
    paddingVertical: 18,
  },
  pinTopBar: { alignSelf: 'flex-start' },
  backCircleDark: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: border.control,
    borderColor: 'rgba(243, 240, 232, 0.35)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  pinTitle: {
    fontFamily: fonts.display,
    fontSize: 36,
    color: colors.inkOnDark,
    marginTop: 18,
    textAlign: 'center',
  },
  pinSub: {
    fontFamily: fonts.serif,
    fontSize: 15,
    color: colors.inkOnDarkMuted,
    marginTop: 6,
    textAlign: 'center',
  },
  errorBox: {
    borderWidth: border.control,
    borderColor: colors.danger,
    backgroundColor: colors.surface,
    borderRadius: radius.sm,
    padding: 12,
    marginBottom: 14,
  },
  errorText: { fontFamily: fonts.serif, fontSize: 13.5, color: colors.danger },
  stageOption: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 14,
    paddingHorizontal: 6,
  },
  stageOptionDiv: { borderTopWidth: border.hairline, borderTopColor: colors.divider },
  stageOptionText: { fontFamily: fonts.serifMedium, fontSize: 16, color: colors.ink },
});
