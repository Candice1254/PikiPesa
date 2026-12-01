import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type {
  NotificationItem,
  PilotEvidence,
  Rider,
  RiderDashboard,
} from '../types/models';

const API_URL_STORAGE_KEY = 'pikipesa_api_base_url';

export const DEFAULT_API_URL =
  Platform.OS === 'android' ? 'http://10.0.2.2:4000' : 'http://192.168.100.38:4000';

let currentApiUrl = DEFAULT_API_URL;

export async function loadSavedApiUrl(): Promise<string> {
  const saved = await AsyncStorage.getItem(API_URL_STORAGE_KEY);
  if (saved) {
    currentApiUrl = saved;
  }
  return currentApiUrl;
}

export async function setApiBaseUrl(url: string): Promise<string> {
  const cleaned = url.trim().replace(/\/$/, '');
  currentApiUrl = cleaned || DEFAULT_API_URL;
  await AsyncStorage.setItem(API_URL_STORAGE_KEY, currentApiUrl);
  return currentApiUrl;
}

export function getApiBaseUrl(): string {
  return currentApiUrl;
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const url = `${currentApiUrl}${path}`;
  const res = await fetch(url, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers || {}),
    },
  });

  const text = await res.text();
  let json: any = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = { raw: text };
  }

  if (!res.ok) {
    const msg = json?.error || json?.message || `Request failed (${res.status})`;
    throw new Error(msg);
  }
  return json as T;
}

export const api = {
  health: () =>
    request<{
      status: string;
      darajaMode: string;
      stellarMode: string;
      fxRateKesPerUsd: number;
    }>('/health'),

  onboardRider: (payload: {
    fullName: string;
    phoneNumber: string;
    nationalId: string;
    bikePlate: string;
    stageName: string;
    sweepPercentage: number;
    stellarPublicKey: string;
  }) =>
    request<{ rider: Rider }>('/api/riders/onboard', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  findRiderByPhone: (phone: string) =>
    request<{ rider: Rider }>(`/api/riders/by-phone/${encodeURIComponent(phone)}`),

  getDashboard: (riderId: string, syncChain = false) =>
    request<RiderDashboard>(
      `/api/riders/${riderId}/dashboard${syncChain ? '?syncChain=true' : ''}`,
    ),

  updateSweepRule: (
    riderId: string,
    payload: { percentage?: number; minFareKes?: number; enabled?: boolean },
  ) =>
    request<{ sweepRule: Rider['sweepRule'] }>(`/api/riders/${riderId}/sweep-rule`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  getTrustlineXdr: (riderId: string) =>
    request<{
      xdr: string | null;
      alreadyActive: boolean;
      networkPassphrase: string;
      assetCode: string;
      assetIssuer: string;
    }>(`/api/riders/${riderId}/vault/trustline-xdr`, { method: 'POST', body: '{}' }),

  submitSignedTrustline: (riderId: string, signedXdr: string) =>
    request<{ ok: boolean; txHash: string; explorerUrl: string | null }>(
      `/api/riders/${riderId}/vault/submit-trustline`,
      {
        method: 'POST',
        body: JSON.stringify({ signedXdr }),
      },
    ),

  reconcileVault: (riderId: string) =>
    request<{
      retried: number;
      recovered: number;
      ledgerUsdBalance: number;
      onChainUsdBalance: number | null;
      reconciled: boolean;
    }>(`/api/riders/${riderId}/reconcile`, { method: 'POST', body: '{}' }),

  triggerStkPush: (payload: {
    riderId: string;
    customerPhone: string;
    amountKes: number;
    description?: string;
  }) =>
    request<{
      stk: {
        mode: string;
        checkoutRequestId: string;
        customerMessage: string;
      };
      settledImmediately: boolean;
      fare: any;
      settlement: any;
    }>('/api/daraja/stk-push', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  simulateC2BFare: (payload: {
    riderId: string;
    amountKes: number;
    customerPhone?: string;
  }) =>
    request<{ ok: boolean; fare: any; settlement: any }>('/api/daraja/simulate-fare', {
      method: 'POST',
      body: JSON.stringify({ ...payload, channel: 'C2B' }),
    }),

  getNotifications: (riderId: string) =>
    request<{ notifications: NotificationItem[] }>(`/api/riders/${riderId}/notifications`),

  sendUssd: async (phoneNumber: string, text: string): Promise<string> => {
    const res = await fetch(`${currentApiUrl}/api/ussd/callback`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sessionId: 'APP_USSD_PREVIEW',
        phoneNumber,
        text,
      }),
    });
    return res.text();
  },

  getPilotEvidence: () => request<PilotEvidence>('/api/pilot/evidence'),
};
