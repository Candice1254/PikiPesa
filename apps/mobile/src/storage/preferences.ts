import AsyncStorage from '@react-native-async-storage/async-storage';
import { sha256 } from '@noble/hashes/sha2.js';

const PIN_KEY_PREFIX = 'pikipesa_pin_hash_v1:';
const GOAL_KEY_PREFIX = 'pikipesa_goal_v1:';
const BALANCE_HIDDEN_KEY = 'pikipesa_balance_hidden_v1';
const LANGUAGE_KEY = 'pikipesa_language';

export type Language = 'en' | 'sw';

export interface SavingsGoal {
  id: string;
  title: string;
  targetUsd: number;
}

export const DEFAULT_GOALS: SavingsGoal[] = [
  { id: 'tyres', title: 'New tyres', targetUsd: 400 },
  { id: 'school', title: 'School fees', targetUsd: 250 },
  { id: 'bike', title: 'Own the bike', targetUsd: 1200 },
];

function hashPin(riderId: string, pin: string): string {
  const input = `pikipesa:${riderId}:${pin}`;
  const bytes = new Uint8Array(input.length);
  for (let i = 0; i < input.length; i++) {
    bytes[i] = input.charCodeAt(i) & 0xff;
  }
  const digest = sha256(bytes);
  let hex = '';
  for (let i = 0; i < digest.length; i++) {
    hex += digest[i].toString(16).padStart(2, '0');
  }
  return hex;
}

export async function saveRiderPin(riderId: string, pin: string): Promise<void> {
  await AsyncStorage.setItem(`${PIN_KEY_PREFIX}${riderId}`, hashPin(riderId, pin));
}

export async function hasRiderPin(riderId: string): Promise<boolean> {
  const saved = await AsyncStorage.getItem(`${PIN_KEY_PREFIX}${riderId}`);
  return Boolean(saved);
}

export async function verifyRiderPin(riderId: string, pin: string): Promise<boolean> {
  const saved = await AsyncStorage.getItem(`${PIN_KEY_PREFIX}${riderId}`);
  if (!saved) return true;
  return saved === hashPin(riderId, pin);
}

export async function saveRiderGoal(riderId: string, goal: SavingsGoal): Promise<void> {
  await AsyncStorage.setItem(`${GOAL_KEY_PREFIX}${riderId}`, JSON.stringify(goal));
}

export async function loadRiderGoal(riderId: string): Promise<SavingsGoal> {
  const raw = await AsyncStorage.getItem(`${GOAL_KEY_PREFIX}${riderId}`);
  if (!raw) return DEFAULT_GOALS[0];
  try {
    const parsed = JSON.parse(raw) as SavingsGoal;
    if (parsed?.title && parsed?.targetUsd > 0) {
      return { id: parsed.id || 'tyres', title: parsed.title, targetUsd: parsed.targetUsd };
    }
  } catch {
    // fallback
  }
  return DEFAULT_GOALS[0];
}

export async function loadBalanceHidden(): Promise<boolean> {
  return (await AsyncStorage.getItem(BALANCE_HIDDEN_KEY)) === 'true';
}

export async function saveBalanceHidden(hidden: boolean): Promise<void> {
  await AsyncStorage.setItem(BALANCE_HIDDEN_KEY, hidden ? 'true' : 'false');
}

export async function loadLanguage(): Promise<Language> {
  const saved = await AsyncStorage.getItem(LANGUAGE_KEY);
  return saved === 'sw' ? 'sw' : 'en';
}

export async function saveLanguage(lang: Language): Promise<void> {
  await AsyncStorage.setItem(LANGUAGE_KEY, lang);
}
