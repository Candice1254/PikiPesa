import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { api, loadSavedApiUrl } from './src/api/client';
import { LanguageProvider, useI18n } from './src/i18n';
import { OnboardingScreen } from './src/screens/OnboardingScreen';
import { PinLockScreen } from './src/screens/PinLockScreen';
import { DashboardScreen } from './src/screens/DashboardScreen';
import { CollectFareScreen } from './src/screens/CollectFareScreen';
import { VaultRuleScreen } from './src/screens/VaultRuleScreen';
import { CreditScreen } from './src/screens/CreditScreen';
import { ProfileScreen } from './src/screens/ProfileScreen';
import {
  DEFAULT_GOALS,
  hasRiderPin,
  loadBalanceHidden,
  loadLanguage,
  loadRiderGoal,
  saveLanguage,
  type Language,
  type SavingsGoal,
} from './src/storage/preferences';
import { border, colors, fonts, radius, spacing, type } from './src/theme/tokens';
import type { Rider, RiderDashboard } from './src/types/models';

const ACTIVE_RIDER_ID_KEY = 'pikipesa_active_rider_id';
const ACTIVE_RIDER_NAME_KEY = 'pikipesa_active_rider_name';

type TabKey = 'home' | 'collect' | 'vault' | 'credit' | 'profile';

function MainApp({
  onSurfaceBgChange,
  onDarkBarChange,
}: {
  onSurfaceBgChange: (bg: string) => void;
  onDarkBarChange: (isLightContent: boolean) => void;
}) {
  const { t } = useI18n();
  const [booting, setBooting] = useState(true);
  const [riderId, setRiderId] = useState<string | null>(null);
  const [cachedName, setCachedName] = useState('PikiPesa Rider');
  const [pinLocked, setPinLocked] = useState(false);
  const [onboardStep, setOnboardStep] = useState<'welcome' | 'login' | 'kyc' | 'savings' | 'pin'>('welcome');

  const [dashboard, setDashboard] = useState<RiderDashboard | null>(null);
  const [goal, setGoal] = useState<SavingsGoal>(DEFAULT_GOALS[0]);
  const [balanceHidden, setBalanceHidden] = useState(false);

  const [refreshing, setRefreshing] = useState(false);
  const [tab, setTab] = useState<TabKey>('home');
  const [loadError, setLoadError] = useState<string | null>(null);

  const fetchDashboard = useCallback(async (id: string, syncChain = false) => {
    setRefreshing(true);
    setLoadError(null);
    try {
      const data = await api.getDashboard(id, syncChain);
      setDashboard(data);
      setCachedName(data.rider.fullName);
      await AsyncStorage.setItem(ACTIVE_RIDER_NAME_KEY, data.rider.fullName);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Unable to reach PikiPesa server');
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    (async () => {
      await loadSavedApiUrl();
      const [savedId, savedName, hidden] = await Promise.all([
        AsyncStorage.getItem(ACTIVE_RIDER_ID_KEY),
        AsyncStorage.getItem(ACTIVE_RIDER_NAME_KEY),
        loadBalanceHidden(),
      ]);
      setBalanceHidden(hidden);

      if (savedId) {
        setRiderId(savedId);
        if (savedName) setCachedName(savedName);
        const [needsPin, savedGoal] = await Promise.all([
          hasRiderPin(savedId),
          loadRiderGoal(savedId),
        ]);
        setGoal(savedGoal);
        setPinLocked(needsPin);
        await fetchDashboard(savedId, false);
      }
      setBooting(false);
    })();
  }, [fetchDashboard]);

  // Keep SafeArea background & StatusBar synced to active screen
  useEffect(() => {
    if (booting) {
      onSurfaceBgChange(colors.ink);
      onDarkBarChange(true);
    } else if (!riderId) {
      if (onboardStep === 'welcome') {
        onSurfaceBgChange(colors.accent);
        onDarkBarChange(false);
      } else if (onboardStep === 'pin') {
        onSurfaceBgChange(colors.ink);
        onDarkBarChange(true);
      } else {
        onSurfaceBgChange(colors.bg);
        onDarkBarChange(false);
      }
    } else if (pinLocked) {
      onSurfaceBgChange(colors.ink);
      onDarkBarChange(true);
    } else {
      onSurfaceBgChange(colors.bg);
      onDarkBarChange(false);
    }
  }, [booting, riderId, onboardStep, pinLocked, onSurfaceBgChange, onDarkBarChange]);

  async function handleOnboardComplete(rider: Rider) {
    await AsyncStorage.setItem(ACTIVE_RIDER_ID_KEY, rider.id);
    await AsyncStorage.setItem(ACTIVE_RIDER_NAME_KEY, rider.fullName);
    const savedGoal = await loadRiderGoal(rider.id);
    setGoal(savedGoal);
    setCachedName(rider.fullName);
    setRiderId(rider.id);
    setPinLocked(false);
    setTab('home');
    await fetchDashboard(rider.id, true);
  }

  async function handleLogout() {
    await AsyncStorage.removeItem(ACTIVE_RIDER_ID_KEY);
    await AsyncStorage.removeItem(ACTIVE_RIDER_NAME_KEY);
    setRiderId(null);
    setDashboard(null);
    setPinLocked(false);
    setOnboardStep('welcome');
    setLoadError(null);
  }

  if (booting) {
    return (
      <View style={[styles.center, { backgroundColor: colors.ink }]}>
        <ActivityIndicator size="large" color={colors.accent} />
      </View>
    );
  }

  if (!riderId) {
    return (
      <OnboardingScreen
        onComplete={handleOnboardComplete}
        onStepChange={setOnboardStep}
      />
    );
  }

  if (pinLocked) {
    return (
      <PinLockScreen
        riderId={riderId}
        riderName={dashboard?.rider.fullName || cachedName}
        onUnlocked={() => setPinLocked(false)}
        onSwitchAccount={handleLogout}
      />
    );
  }

  if (!dashboard) {
    return (
      <View style={styles.center}>
        <Text style={styles.errorTitle}>Unable to connect</Text>
        <Text style={styles.errorSub}>
          {loadError || 'Check your internet connection and try again.'}
        </Text>
        <TouchableOpacity
          activeOpacity={0.85}
          style={styles.retryBtn}
          onPress={() => fetchDashboard(riderId, false)}
        >
          <Text style={styles.retryText}>Try Again</Text>
        </TouchableOpacity>
        <TouchableOpacity style={{ marginTop: 14 }} onPress={handleLogout}>
          <Text style={styles.switchLink}>{t.switchAcct}</Text>
        </TouchableOpacity>
      </View>
    );
  }

  const tabs: Array<{ key: TabKey; label: string }> = [
    { key: 'home', label: t.tabs[0] },
    { key: 'collect', label: t.tabs[1] },
    { key: 'vault', label: t.tabs[2] },
    { key: 'credit', label: t.tabs[3] },
    { key: 'profile', label: t.tabs[4] },
  ];

  return (
    <View style={styles.shell}>
      <View style={styles.content}>
        {tab === 'home' ? (
          <DashboardScreen
            dashboard={dashboard}
            goal={goal}
            balanceHidden={balanceHidden}
            onToggleHidden={setBalanceHidden}
            refreshing={refreshing}
            onRefresh={(syncChain) => fetchDashboard(riderId, syncChain)}
            onOpenCollect={() => setTab('collect')}
            onOpenRules={() => setTab('vault')}
            onOpenCredit={() => setTab('credit')}
          />
        ) : null}

        {tab === 'collect' ? (
          <CollectFareScreen
            dashboard={dashboard}
            onFareCompleted={() => fetchDashboard(riderId, true)}
          />
        ) : null}

        {tab === 'vault' ? (
          <VaultRuleScreen
            dashboard={dashboard}
            goal={goal}
            onGoalChanged={setGoal}
            onUpdated={() => fetchDashboard(riderId, true)}
          />
        ) : null}

        {tab === 'credit' ? <CreditScreen dashboard={dashboard} /> : null}

        {tab === 'profile' ? (
          <ProfileScreen
            dashboard={dashboard}
            onRefresh={(syncChain) => fetchDashboard(riderId, syncChain)}
            onLogout={handleLogout}
          />
        ) : null}
      </View>

      {/* Text-only 5-column Tab Bar (Surface bg, 1pt Line top border, active = Reflector fill) */}
      <View style={styles.tabBar}>
        {tabs.map(({ key, label }) => {
          const active = tab === key;
          return (
            <TouchableOpacity
              key={key}
              activeOpacity={0.85}
              style={[styles.tabBtn, active && styles.tabBtnActive]}
              onPress={() => setTab(key)}
            >
              <Text style={styles.tabLabel} numberOfLines={1}>
                {label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );
}

export default function App() {
  const [lang, setLang] = useState<Language>('en');
  const [safeBg, setSafeBg] = useState(colors.ink);
  const [lightBar, setLightBar] = useState(true);

  useEffect(() => {
    loadLanguage().then(setLang).catch(() => {});
  }, []);

  const handleSetLanguage = useCallback((next: Language) => {
    setLang(next);
    saveLanguage(next).catch(() => {});
  }, []);

  return (
    <LanguageProvider lang={lang} setLanguage={handleSetLanguage}>
      <SafeAreaProvider>
        <StatusBar barStyle={lightBar ? 'light-content' : 'dark-content'} />
        <SafeAreaView style={[styles.safe, { backgroundColor: safeBg }]} edges={['top', 'bottom']}>
          <MainApp
            onSurfaceBgChange={setSafeBg}
            onDarkBarChange={setLightBar}
          />
        </SafeAreaView>
      </SafeAreaProvider>
    </LanguageProvider>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  shell: { flex: 1, backgroundColor: colors.bg },
  content: { flex: 1 },
  center: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: spacing.xl,
    backgroundColor: colors.bg,
  },
  errorTitle: { fontFamily: fonts.display, fontSize: 28, color: colors.ink, textAlign: 'center' },
  errorSub: {
    ...type.bodySm,
    color: colors.inkSecondary,
    textAlign: 'center',
    marginTop: 6,
  },
  retryBtn: {
    marginTop: 18,
    backgroundColor: colors.ink,
    paddingHorizontal: 26,
    height: 52,
    borderRadius: radius.md,
    justifyContent: 'center',
  },
  retryText: { fontFamily: fonts.display, fontSize: 19, color: colors.bg },
  switchLink: {
    fontFamily: fonts.serifMedium,
    fontSize: 14.5,
    color: colors.ink,
    textDecorationLine: 'underline',
  },
  tabBar: {
    flexDirection: 'row',
    backgroundColor: colors.surface,
    borderTopWidth: border.hairline,
    borderTopColor: colors.border,
    paddingTop: 10,
    paddingBottom: 6,
    paddingHorizontal: 10,
    gap: 4,
  },
  tabBtn: {
    flex: 1,
    height: 44,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabBtnActive: {
    backgroundColor: colors.accent,
  },
  tabLabel: {
    ...type.tab,
    color: colors.ink,
  },
});
