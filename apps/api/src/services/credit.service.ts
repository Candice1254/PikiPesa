import type { CreditHealthDTO } from '@pikipesa/shared';

interface FareLike {
  amountKes: number;
  createdAt: Date;
  settlement?: { status: string; usdAmount: number } | null;
}

/**
 * Computes a transparent, rider-owned portable credit health score (300 - 850)
 * derived solely from verified M-Pesa fare history and USD savings consistency.
 */
export function computeCreditHealth(confirmedFares: FareLike[]): CreditHealthDTO {
  const count = confirmedFares.length;
  const totalEarningsKes = confirmedFares.reduce((sum, f) => sum + f.amountKes, 0);

  const uniqueDays = new Set(
    confirmedFares.map((f) => f.createdAt.toISOString().slice(0, 10)),
  );
  const activeDaysCount = uniqueDays.size;

  const settledSweepsCount = confirmedFares.filter(
    (f) => f.settlement && (f.settlement.status === 'SETTLED' || f.settlement.status === 'CLAIMABLE'),
  ).length;
  const savingsConsistencyPct =
    count > 0 ? Math.round((settledSweepsCount / count) * 100) : 0;

  // Estimate weekly income from active days (scaled to a 6-day riding week)
  const avgDailyIncome = activeDaysCount > 0 ? totalEarningsKes / activeDaysCount : 0;
  const estimatedWeeklyIncomeKes = Math.round(avgDailyIncome * 6);

  // Scoring breakdown (base 350, max 850):
  // - Volume consistency (up to +180)
  // - Active days / streak (up to +140)
  // - Dollar savings discipline (up to +130)
  // - Verified income velocity (up to +50)
  const volumePts = Math.min(180, count * 12);
  const daysPts = Math.min(140, activeDaysCount * 14);
  const savingsPts = Math.round((savingsConsistencyPct / 100) * 130);
  const velocityPts = Math.min(50, Math.round(totalEarningsKes / 500));

  const score =
    count === 0
      ? 400
      : Math.min(850, Math.max(300, Math.round(350 + volumePts + daysPts + savingsPts + velocityPts)));

  let tier: CreditHealthDTO['tier'] = 'Starter';
  let multiplier = 0.5;
  let summary = 'Complete more M-Pesa fares to build your verified SACCO income record.';

  if (score >= 720) {
    tier = 'SACCO Ready';
    multiplier = 2.5;
    summary = 'Strong verified fare history and dollar savings. Ready for low-interest SACCO credit without a bike kill-switch.';
  } else if (score >= 600) {
    tier = 'Strong';
    multiplier = 1.75;
    summary = 'Consistent verified fares and steady dollar savings. Close to top-tier SACCO loan rates.';
  } else if (score >= 480) {
    tier = 'Building';
    multiplier = 1.0;
    summary = 'Your portable income record is growing with every auto-saved M-Pesa fare.';
  }

  const eligibleSaccoLimitKes =
    count === 0 ? 0 : Math.round((estimatedWeeklyIncomeKes * multiplier) / 500) * 500;

  return {
    score,
    tier,
    verifiedFaresCount: count,
    activeDaysCount,
    totalVerifiedEarningsKes: Math.round(totalEarningsKes),
    estimatedWeeklyIncomeKes,
    savingsConsistencyPct,
    eligibleSaccoLimitKes,
    summary,
  };
}
