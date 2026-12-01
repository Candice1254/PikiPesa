import { prisma } from '../db/prisma';
import { getOnChainUsdBalance, settleUsdToVault } from './stellar.service';

/**
 * Retries any FAILED or PENDING vault settlements for a rider and compares
 * ledger USD balance against live Stellar Horizon balance.
 */
export async function reconcileRiderVault(riderId: string) {
  const rider = await prisma.rider.findUnique({
    where: { id: riderId },
    include: {
      settlements: {
        include: { fare: true },
        orderBy: { createdAt: 'asc' },
      },
    },
  });

  if (!rider) {
    throw new Error('Rider not found');
  }

  let retried = 0;
  let recovered = 0;

  for (const s of rider.settlements) {
    if (s.status === 'FAILED' || s.status === 'PENDING') {
      retried++;
      try {
        const res = await settleUsdToVault({
          riderPublicKey: rider.stellarPublicKey,
          usdAmount: s.usdAmount,
          mpesaReceiptNumber: s.fare.mpesaReceiptNumber,
        });
        await prisma.vaultSettlement.update({
          where: { id: s.id },
          data: {
            status: res.status,
            assetCode: res.assetCode,
            assetIssuer: res.assetIssuer,
            stellarTxHash: res.stellarTxHash,
            settledAt: new Date(),
            retryCount: { increment: 1 },
            errorMessage: null,
          },
        });
        recovered++;
      } catch (err) {
        await prisma.vaultSettlement.update({
          where: { id: s.id },
          data: {
            status: 'FAILED',
            retryCount: { increment: 1 },
            errorMessage: err instanceof Error ? err.message.slice(0, 400) : 'Retry failed',
          },
        });
      }
    }
  }

  const updatedSettlements = await prisma.vaultSettlement.findMany({
    where: { riderId, status: { in: ['SETTLED', 'CLAIMABLE'] } },
  });
  const ledgerUsdBalance =
    Math.round(updatedSettlements.reduce((sum, s) => sum + s.usdAmount, 0) * 10000) / 10000;
  const onChainUsdBalance = await getOnChainUsdBalance(rider.stellarPublicKey);

  const discrepancyUsd =
    onChainUsdBalance !== null
      ? Math.round(Math.abs(ledgerUsdBalance - onChainUsdBalance) * 10000) / 10000
      : null;

  return {
    riderId,
    retried,
    recovered,
    ledgerUsdBalance,
    onChainUsdBalance,
    discrepancyUsd,
    reconciled: discrepancyUsd === null ? true : discrepancyUsd < 0.01,
  };
}
