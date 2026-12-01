import type { FastifyInstance } from 'fastify';
import { prisma } from '../db/prisma';
import { env } from '../config/env';
import { getExplorerTxUrl } from '../services/stellar.service';

/**
 * Pilot Stage summary & Ambassador Evidence Pack endpoint (Deliverable 3).
 * Produces anonymized M-Pesa receipt IDs paired with corresponding Stellar USD
 * transaction hashes and stage totals.
 */
export async function stageRoutes(app: FastifyInstance) {
  app.get('/api/pilot/evidence', async () => {
    const stages = await prisma.stage.findMany({
      include: {
        riders: {
          include: {
            sweepRule: true,
            fares: {
              where: { status: 'CONFIRMED' },
              include: { settlement: true },
              orderBy: { createdAt: 'desc' },
            },
          },
        },
      },
    });

    let totalFaresCount = 0;
    let totalFaresKes = 0;
    let totalSweptUsd = 0;

    const anonymizedLedger: Array<{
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
    }> = [];

    const stageSummaries = stages.map((stage) => {
      let stageFaresKes = 0;
      let stageVaultUsd = 0;

      stage.riders.forEach((rider, idx) => {
        const alias = `Rider-${stage.name.slice(0, 3).toUpperCase()}-${String(idx + 1).padStart(2, '0')}`;
        rider.fares.forEach((fare) => {
          totalFaresCount++;
          totalFaresKes += fare.amountKes;
          stageFaresKes += fare.amountKes;

          if (fare.settlement && (fare.settlement.status === 'SETTLED' || fare.settlement.status === 'CLAIMABLE')) {
            totalSweptUsd += fare.settlement.usdAmount;
            stageVaultUsd += fare.settlement.usdAmount;
          }

          anonymizedLedger.push({
            riderAlias: alias,
            stage: stage.name,
            mpesaReceiptNumber: fare.mpesaReceiptNumber,
            channel: fare.channel,
            amountKes: fare.amountKes,
            sweepPercentage: fare.settlement?.sweepPercentage ?? null,
            usdSettled: fare.settlement?.usdAmount ?? null,
            settlementStatus: fare.settlement?.status ?? null,
            stellarTxHash: fare.settlement?.stellarTxHash ?? null,
            stellarExplorerUrl: getExplorerTxUrl(fare.settlement?.stellarTxHash ?? null),
            timestamp: fare.createdAt.toISOString(),
          });
        });
      });

      return {
        stageId: stage.id,
        stageName: stage.name,
        location: stage.location,
        ridersCount: stage.riders.length,
        totalFaresKes: Math.round(stageFaresKes),
        totalVaultUsd: Math.round(stageVaultUsd * 10000) / 10000,
      };
    });

    return {
      generatedAt: new Date().toISOString(),
      stellarNetwork: env.STELLAR_MODE,
      darajaMode: env.DARAJA_MODE,
      summary: {
        stagesCount: stages.length,
        ridersCount: stages.reduce((s, st) => s + st.riders.length, 0),
        totalConfirmedFares: totalFaresCount,
        totalFaresKes: Math.round(totalFaresKes),
        totalVaultUsd: Math.round(totalSweptUsd * 10000) / 10000,
      },
      stages: stageSummaries,
      anonymizedLedger: anonymizedLedger.slice(0, 100),
    };
  });
}
