export type FareChannel = 'C2B' | 'STK_PUSH' | 'SIMULATED_C2B';
export type FareStatus = 'PENDING' | 'CONFIRMED' | 'FAILED';
export type SettlementStatus = 'PENDING' | 'SETTLED' | 'CLAIMABLE' | 'FAILED';

export interface AutoSweepRule {
  id: string;
  riderId: string;
  percentage: number;
  minFareKes: number;
  enabled: boolean;
  updatedAt: string;
}

export interface Rider {
  id: string;
  fullName: string;
  phoneNumber: string;
  nationalIdMasked: string;
  bikePlate: string;
  stageName: string;
  mpesaTillRef: string;
  kycStatus: 'BASIC' | 'VERIFIED';
  stellarPublicKey: string;
  vaultFunded: boolean;
  trustlineActive: boolean;
  createdAt: string;
  sweepRule?: AutoSweepRule;
}

export interface FareActivity {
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

export interface CreditHealth {
  score: number;
  tier: 'Starter' | 'Building' | 'Strong' | 'SACCO Ready';
  verifiedFaresCount: number;
  activeDaysCount: number;
  totalVerifiedEarningsKes: number;
  estimatedWeeklyIncomeKes: number;
  savingsConsistencyPct: number;
  eligibleSaccoLimitKes: number;
  summary: string;
}

export interface RiderDashboard {
  rider: Rider;
  fxRateKesPerUsd: number;
  todayEarningsKes: number;
  totalEarningsKes: number;
  vaultBalanceUsd: number;
  vaultBalanceKesApprox: number;
  onChainUsdBalance: number | null;
  pendingSweepsCount: number;
  creditHealth: CreditHealth;
  recentActivity: FareActivity[];
  stellarNetwork: 'testnet' | 'mainnet' | 'simulated';
  usdAssetCode: string;
  usdAssetIssuer: string | null;
}

export interface NotificationItem {
  id: string;
  channel: string;
  recipient: string;
  message: string;
  status: string;
  createdAt: string;
}

export interface PilotEvidence {
  generatedAt: string;
  stellarNetwork: string;
  darajaMode: string;
  summary: {
    stagesCount: number;
    ridersCount: number;
    totalConfirmedFares: number;
    totalFaresKes: number;
    totalVaultUsd: number;
  };
  stages: Array<{
    stageId: string;
    stageName: string;
    location: string;
    ridersCount: number;
    totalFaresKes: number;
    totalVaultUsd: number;
  }>;
  anonymizedLedger: Array<{
    riderAlias: string;
    stage: string;
    mpesaReceiptNumber: string;
    channel: string;
    amountKes: number;
    sweepPercentage: number | null;
    usdSettled: number | null;
    settlementStatus: string | null;
    stellarTxHash: string | null;
    stellarExplorerUrl: string | null;
    timestamp: string;
  }>;
}

export function formatKes(amount: number): string {
  return `KES ${Math.round(amount).toLocaleString('en-US')}`;
}

export function formatUsd(amount: number): string {
  return `$${amount.toFixed(2)}`;
}
