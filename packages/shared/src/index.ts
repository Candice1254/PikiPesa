export type FareChannel = 'C2B' | 'STK_PUSH' | 'SIMULATED_C2B';
export type FareStatus = 'PENDING' | 'CONFIRMED' | 'FAILED';
export type SettlementStatus = 'PENDING' | 'SETTLED' | 'CLAIMABLE' | 'FAILED';
export type KycStatus = 'BASIC' | 'VERIFIED';

export interface AutoSweepRuleDTO {
  id: string;
  riderId: string;
  percentage: number; // e.g. 10 means 10%
  minFareKes: number; // minimum fare eligible for sweep
  enabled: boolean;
  updatedAt: string;
}

export interface RiderDTO {
  id: string;
  fullName: string;
  phoneNumber: string; // normalized 2547XXXXXXXX
  nationalIdMasked: string;
  bikePlate: string;
  stageName: string;
  mpesaTillRef: string;
  kycStatus: KycStatus;
  stellarPublicKey: string;
  vaultFunded: boolean;
  trustlineActive: boolean;
  createdAt: string;
  sweepRule?: AutoSweepRuleDTO;
}

export interface FareActivityDTO {
  id: string;
  mpesaReceiptNumber: string;
  channel: FareChannel;
  payerPhone: string;
  amountKes: number;
  status: FareStatus;
  createdAt: string;
  sweep?: {
    id: string;
    sweepPercentage: number;
    sweptKes: number;
    fxRateKesPerUsd: number;
    usdAmount: number;
    status: SettlementStatus;
    stellarTxHash: string | null;
    stellarExplorerUrl: string | null;
    settledAt: string | null;
    errorMessage: string | null;
  } | null;
}

export interface CreditHealthDTO {
  score: number; // 300 - 850
  tier: 'Starter' | 'Building' | 'Strong' | 'SACCO Ready';
  verifiedFaresCount: number;
  activeDaysCount: number;
  totalVerifiedEarningsKes: number;
  estimatedWeeklyIncomeKes: number;
  savingsConsistencyPct: number;
  eligibleSaccoLimitKes: number;
  summary: string;
}

export interface RiderDashboardDTO {
  rider: RiderDTO;
  fxRateKesPerUsd: number;
  todayEarningsKes: number;
  totalEarningsKes: number;
  vaultBalanceUsd: number;
  vaultBalanceKesApprox: number;
  onChainUsdBalance: number | null;
  pendingSweepsCount: number;
  creditHealth: CreditHealthDTO;
  recentActivity: FareActivityDTO[];
  stellarNetwork: 'testnet' | 'mainnet' | 'simulated';
  usdAssetCode: string;
  usdAssetIssuer: string | null;
}

export interface OnboardingPayload {
  fullName: string;
  phoneNumber: string;
  nationalId: string;
  bikePlate: string;
  stageName: string;
  mpesaTillRef?: string;
  sweepPercentage?: number;
  stellarPublicKey: string;
}

export interface StkPushPayload {
  riderId: string;
  customerPhone: string;
  amountKes: number;
  description?: string;
}

export interface SimulateFarePayload {
  riderId: string;
  customerPhone?: string;
  amountKes: number;
  channel?: FareChannel;
}

/**
 * Normalizes Kenyan phone numbers into Daraja 254XXXXXXXXX format.
 * Accepts 07..., 01..., +2547..., 2547..., 7...
 */
export function normalizeKenyanPhone(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (/^254[17]\d{8}$/.test(digits)) {
    return digits;
  }
  if (/^0[17]\d{8}$/.test(digits)) {
    return `254${digits.slice(1)}`;
  }
  if (/^[17]\d{8}$/.test(digits)) {
    return `254${digits}`;
  }
  throw new Error('Enter a valid Kenyan M-Pesa number (e.g. 0712345678 or 254712345678)');
}

export function maskNationalId(nationalId: string): string {
  const cleaned = nationalId.replace(/\s+/g, '');
  if (cleaned.length <= 4) return cleaned;
  return `${'*'.repeat(cleaned.length - 4)}${cleaned.slice(-4)}`;
}

export function computeSweepAmounts(
  fareKes: number,
  percentage: number,
  fxRateKesPerUsd: number,
): { sweptKes: number; usdAmount: number } {
  const safePct = Math.max(0, Math.min(50, percentage));
  const sweptKes = Math.round((fareKes * safePct) / 100 * 100) / 100;
  const usdAmount = Math.round((sweptKes / fxRateKesPerUsd) * 10000) / 10000;
  return { sweptKes, usdAmount };
}

export function formatKes(amount: number): string {
  return `KES ${amount.toLocaleString('en-KE', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  })}`;
}

export function formatUsd(amount: number): string {
  return `$${amount.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}
