import { computeSweepAmounts, formatKes, formatUsd } from '@pikipesa/shared';
import { env } from '../config/env';
import { prisma } from '../db/prisma';
import { settleUsdToVault } from './stellar.service';
import { sendRiderSms } from './messaging.service';

export interface ProcessFareInput {
  riderId: string;
  channel: 'C2B' | 'STK_PUSH' | 'SIMULATED_C2B';
  mpesaReceiptNumber: string;
  checkoutRequestId?: string;
  payerPhone: string;
  amountKes: number;
  description?: string;
  rawPayload?: unknown;
}

/**
 * Idempotently records a confirmed M-Pesa fare and executes the configurable
 * auto-sweep into the rider's non-custodial Stellar USD vault.
 */
export async function processConfirmedFareAndSweep(input: ProcessFareInput) {
  // 1. Idempotency check by mpesaReceiptNumber
  const existing = await prisma.fareTransaction.findUnique({
    where: { mpesaReceiptNumber: input.mpesaReceiptNumber },
    include: { settlement: true },
  });

  if (existing && existing.status === 'CONFIRMED') {
    return { fare: existing, settlement: existing.settlement, duplicate: true };
  }

  const rider = await prisma.rider.findUnique({
    where: { id: input.riderId },
    include: { sweepRule: true },
  });

  if (!rider) {
    throw new Error(`Rider not found: ${input.riderId}`);
  }

  // 2. Create or update FareTransaction to CONFIRMED
  const fare = existing
    ? await prisma.fareTransaction.update({
        where: { id: existing.id },
        data: {
          status: 'CONFIRMED',
          amountKes: input.amountKes,
          payerPhone: input.payerPhone,
          rawPayload: input.rawPayload ? JSON.stringify(input.rawPayload) : existing.rawPayload,
        },
      })
    : await prisma.fareTransaction.create({
        data: {
          riderId: rider.id,
          channel: input.channel,
          mpesaReceiptNumber: input.mpesaReceiptNumber,
          checkoutRequestId: input.checkoutRequestId,
          payerPhone: input.payerPhone,
          amountKes: input.amountKes,
          status: 'CONFIRMED',
          description: input.description ?? 'Boda fare',
          rawPayload: input.rawPayload ? JSON.stringify(input.rawPayload) : null,
        },
      });

  // 3. Evaluate Auto-Sweep Rule
  const rule = rider.sweepRule;
  if (!rule || !rule.enabled || rule.percentage <= 0 || input.amountKes < rule.minFareKes) {
    return { fare, settlement: null, duplicate: false };
  }

  const fxRate = env.FX_RATE_KES_PER_USD;
  const { sweptKes, usdAmount } = computeSweepAmounts(input.amountKes, rule.percentage, fxRate);

  if (usdAmount <= 0) {
    return { fare, settlement: null, duplicate: false };
  }

  // 4. Create PENDING VaultSettlement row first (audit trail & retry safety)
  let settlement = await prisma.vaultSettlement.create({
    data: {
      fareId: fare.id,
      riderId: rider.id,
      sweepPercentage: rule.percentage,
      sweptKes,
      fxRateKesPerUsd: fxRate,
      usdAmount,
      assetCode: env.STELLAR_USD_ASSET_CODE || 'USD',
      status: 'PENDING',
    },
  });

  // 5. Settle USD on Stellar (Payment or ClaimableBalance)
  try {
    const result = await settleUsdToVault({
      riderPublicKey: rider.stellarPublicKey,
      usdAmount,
      mpesaReceiptNumber: fare.mpesaReceiptNumber,
    });

    settlement = await prisma.vaultSettlement.update({
      where: { id: settlement.id },
      data: {
        status: result.status,
        assetCode: result.assetCode,
        assetIssuer: result.assetIssuer,
        stellarTxHash: result.stellarTxHash,
        stellarClaimableId: result.stellarClaimableId,
        settledAt: new Date(),
        errorMessage: null,
      },
    });

    // Update trustlineActive flag if direct Payment succeeded
    if (result.status === 'SETTLED' && !rider.trustlineActive) {
      await prisma.rider.update({
        where: { id: rider.id },
        data: { trustlineActive: true, vaultFunded: true },
      });
    }

    // 6. Send everyday-language SMS confirmation (zero crypto jargon)
    const smsText = `PikiPesa: Fare ${formatKes(input.amountKes)} received (${fare.mpesaReceiptNumber}). Auto-saved ${rule.percentage}% (${formatUsd(usdAmount)}) to your Dollar Vault. Dial *384*745# to check balance.`;
    await sendRiderSms(rider.id, rider.phoneNumber, smsText);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Stellar settlement error';
    settlement = await prisma.vaultSettlement.update({
      where: { id: settlement.id },
      data: {
        status: 'FAILED',
        retryCount: { increment: 1 },
        errorMessage: message.slice(0, 400),
      },
    });
  }

  return { fare, settlement, duplicate: false };
}
