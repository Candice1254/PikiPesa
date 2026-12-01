import crypto from 'crypto';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import {
  maskNationalId,
  normalizeKenyanPhone,
  type FareActivityDTO,
  type RiderDashboardDTO,
  type RiderDTO,
} from '@pikipesa/shared';
import { env } from '../config/env';
import { prisma } from '../db/prisma';
import { computeCreditHealth } from '../services/credit.service';
import {
  buildTrustlineXdr,
  ensureAnchorReady,
  getExplorerTxUrl,
  getOnChainUsdBalance,
  isValidStellarPublicKey,
  provisionRiderVault,
  submitSignedXdr,
} from '../services/stellar.service';
import { reconcileRiderVault } from '../services/reconciliation.service';
import { sendRiderSms } from '../services/messaging.service';

const onboardSchema = z.object({
  fullName: z.string().min(2).max(80),
  phoneNumber: z.string().min(9).max(20),
  nationalId: z.string().min(5).max(20),
  bikePlate: z.string().min(3).max(20),
  stageName: z.string().min(2).max(80),
  mpesaTillRef: z.string().min(3).max(24).optional(),
  sweepPercentage: z.number().min(0).max(50).default(10),
  stellarPublicKey: z.string().min(56).max(56),
});

const sweepRuleSchema = z.object({
  percentage: z.number().min(0).max(50).optional(),
  minFareKes: z.number().min(10).max(10000).optional(),
  enabled: z.boolean().optional(),
});

const submitTrustlineSchema = z.object({
  signedXdr: z.string().min(20),
});

function toRiderDTO(r: any): RiderDTO {
  return {
    id: r.id,
    fullName: r.fullName,
    phoneNumber: r.phoneNumber,
    nationalIdMasked: r.nationalIdMasked,
    bikePlate: r.bikePlate,
    stageName: r.stage?.name ?? 'Nairobi Stage',
    mpesaTillRef: r.mpesaTillRef,
    kycStatus: r.kycStatus,
    stellarPublicKey: r.stellarPublicKey,
    vaultFunded: r.vaultFunded,
    trustlineActive: r.trustlineActive,
    createdAt: r.createdAt.toISOString(),
    sweepRule: r.sweepRule
      ? {
          id: r.sweepRule.id,
          riderId: r.sweepRule.riderId,
          percentage: r.sweepRule.percentage,
          minFareKes: r.sweepRule.minFareKes,
          enabled: r.sweepRule.enabled,
          updatedAt: r.sweepRule.updatedAt.toISOString(),
        }
      : undefined,
  };
}

export async function riderRoutes(app: FastifyInstance) {
  // List riders (for pilot/demo switcher)
  app.get('/api/riders', async () => {
    const riders = await prisma.rider.findMany({
      include: { stage: true, sweepRule: true },
      orderBy: { createdAt: 'desc' },
    });
    return { riders: riders.map(toRiderDTO) };
  });

  // Lookup existing rider by Kenyan M-Pesa phone number (quick login)
  app.get('/api/riders/by-phone/:phone', async (req, reply) => {
    const { phone } = req.params as { phone: string };
    let normalized: string;
    try {
      normalized = normalizeKenyanPhone(phone);
    } catch (err) {
      return reply.status(400).send({ error: (err as Error).message });
    }

    const rider = await prisma.rider.findUnique({
      where: { phoneNumber: normalized },
      include: { stage: true, sweepRule: true },
    });

    if (!rider) {
      return reply.status(404).send({ error: 'No rider found with that phone number' });
    }

    return { rider: toRiderDTO(rider) };
  });

  // KYC-lite onboarding + non-custodial Stellar vault provisioning
  app.post('/api/riders/onboard', async (req, reply) => {
    const parsed = onboardSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.status(400).send({
        error: 'Validation failed',
        details: parsed.error.flatten().fieldErrors,
      });
    }

    const data = parsed.data;
    let normalizedPhone: string;
    try {
      normalizedPhone = normalizeKenyanPhone(data.phoneNumber);
    } catch (err) {
      return reply.status(400).send({ error: (err as Error).message });
    }

    if (!isValidStellarPublicKey(data.stellarPublicKey)) {
      return reply.status(400).send({ error: 'Invalid non-custodial Stellar public key' });
    }

    const existingPhone = await prisma.rider.findUnique({
      where: { phoneNumber: normalizedPhone },
      include: { stage: true, sweepRule: true },
    });
    if (existingPhone) {
      return reply.status(409).send({
        error: 'A rider with this phone number is already registered',
        rider: toRiderDTO(existingPhone),
      });
    }

    const cleanPlate = data.bikePlate.trim().toUpperCase().replace(/\s+/g, '');
    const baseTillRef = (
      data.mpesaTillRef?.trim().toUpperCase() || `PKP-${cleanPlate.slice(-5)}`
    ).replace(/[^A-Z0-9-]/g, '');

    // Guarantee a unique mpesaTillRef even if two riders share a bike plate
    let mpesaTillRef = baseTillRef;
    let suffixNum = 2;
    while (await prisma.rider.findUnique({ where: { mpesaTillRef } })) {
      mpesaTillRef = `${baseTillRef}${suffixNum}`;
      suffixNum++;
    }

    const stage = await prisma.stage.upsert({
      where: { name: data.stageName.trim() },
      update: {},
      create: { name: data.stageName.trim(), location: 'Nairobi' },
    });

    const nationalIdHash = crypto
      .createHash('sha256')
      .update(data.nationalId.trim())
      .digest('hex');

    // Provision non-custodial Stellar Testnet vault (never touches rider secret key)
    let vaultFunded = false;
    let trustlineActive = false;
    try {
      const vaultInfo = await provisionRiderVault(data.stellarPublicKey);
      vaultFunded = vaultInfo.vaultFunded;
      trustlineActive = vaultInfo.trustlineActive;
    } catch (err) {
      req.log.warn({ err }, 'Stellar vault provisioning deferred; will use ClaimableBalance fallback');
    }

    const rider = await prisma.rider.create({
      data: {
        fullName: data.fullName.trim(),
        phoneNumber: normalizedPhone,
        nationalIdHash,
        nationalIdMasked: maskNationalId(data.nationalId),
        bikePlate: cleanPlate,
        mpesaTillRef,
        kycStatus: 'VERIFIED',
        stellarPublicKey: data.stellarPublicKey,
        vaultFunded,
        trustlineActive,
        stageId: stage.id,
        sweepRule: {
          create: {
            percentage: data.sweepPercentage,
            minFareKes: 50,
            enabled: true,
          },
        },
      },
      include: { stage: true, sweepRule: true },
    });

    await sendRiderSms(
      rider.id,
      rider.phoneNumber,
      `Karibu PikiPesa, ${rider.fullName.split(' ')[0]}! Your Dollar Vault is active (${data.sweepPercentage}% auto-save). Till Ref: ${rider.mpesaTillRef}. Dial *384*745# anytime.`,
    );

    return reply.status(201).send({ rider: toRiderDTO(rider) });
  });

  // Build unsigned Stellar trustline XDR for on-device signing (truly non-custodial)
  app.post('/api/riders/:id/vault/trustline-xdr', async (req, reply) => {
    const { id } = req.params as { id: string };
    const rider = await prisma.rider.findUnique({ where: { id } });
    if (!rider) return reply.status(404).send({ error: 'Rider not found' });

    const payload = await buildTrustlineXdr(rider.stellarPublicKey);
    if (payload.alreadyActive && !rider.trustlineActive) {
      await prisma.rider.update({
        where: { id: rider.id },
        data: { trustlineActive: true, vaultFunded: true },
      });
    }
    return payload;
  });

  // Submit rider-signed trustline XDR to Stellar Horizon
  app.post('/api/riders/:id/vault/submit-trustline', async (req, reply) => {
    const { id } = req.params as { id: string };
    const parsed = submitTrustlineSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: 'signedXdr is required' });
    }

    const rider = await prisma.rider.findUnique({ where: { id } });
    if (!rider) return reply.status(404).send({ error: 'Rider not found' });

    const result = await submitSignedXdr(parsed.data.signedXdr);
    await prisma.rider.update({
      where: { id: rider.id },
      data: { trustlineActive: true, vaultFunded: true },
    });

    return { ok: true, ...result };
  });

  // Rider Dashboard: Earnings, USD Vault balance, Credit Health, Recent Activity
  app.get('/api/riders/:id/dashboard', async (req, reply) => {
    const { id } = req.params as { id: string };
    const query = req.query as { syncChain?: string };

    const rider = await prisma.rider.findUnique({
      where: { id },
      include: {
        stage: true,
        sweepRule: true,
        fares: {
          orderBy: { createdAt: 'desc' },
          include: { settlement: true },
        },
      },
    });

    if (!rider) {
      return reply.status(404).send({ error: 'Rider not found' });
    }

    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);

    const confirmedFares = rider.fares.filter((f) => f.status === 'CONFIRMED');
    const todayEarningsKes = confirmedFares
      .filter((f) => f.createdAt >= startOfToday)
      .reduce((sum, f) => sum + f.amountKes, 0);
    const totalEarningsKes = confirmedFares.reduce((sum, f) => sum + f.amountKes, 0);

    const settledSweeps = confirmedFares
      .map((f) => f.settlement)
      .filter((s): s is NonNullable<typeof s> => Boolean(s))
      .filter((s) => s.status === 'SETTLED' || s.status === 'CLAIMABLE');

    const pendingSweepsCount = confirmedFares
      .map((f) => f.settlement)
      .filter((s) => s && (s.status === 'PENDING' || s.status === 'FAILED')).length;

    const vaultBalanceUsd =
      Math.round(settledSweeps.reduce((sum, s) => sum + s.usdAmount, 0) * 10000) / 10000;
    const vaultBalanceKesApprox = Math.round(vaultBalanceUsd * env.FX_RATE_KES_PER_USD);

    const onChainUsdBalance =
      query.syncChain === 'true'
        ? await getOnChainUsdBalance(rider.stellarPublicKey)
        : null;

    const creditHealth = computeCreditHealth(confirmedFares);

    const recentActivity: FareActivityDTO[] = rider.fares.slice(0, 25).map((f) => ({
      id: f.id,
      mpesaReceiptNumber: f.mpesaReceiptNumber,
      channel: f.channel as FareActivityDTO['channel'],
      payerPhone: f.payerPhone,
      amountKes: f.amountKes,
      status: f.status as FareActivityDTO['status'],
      createdAt: f.createdAt.toISOString(),
      sweep: f.settlement
        ? {
            id: f.settlement.id,
            sweepPercentage: f.settlement.sweepPercentage,
            sweptKes: f.settlement.sweptKes,
            fxRateKesPerUsd: f.settlement.fxRateKesPerUsd,
            usdAmount: f.settlement.usdAmount,
            status: f.settlement.status as NonNullable<FareActivityDTO['sweep']>['status'],
            stellarTxHash: f.settlement.stellarTxHash,
            stellarExplorerUrl: getExplorerTxUrl(f.settlement.stellarTxHash),
            settledAt: f.settlement.settledAt ? f.settlement.settledAt.toISOString() : null,
            errorMessage: f.settlement.errorMessage,
          }
        : null,
    }));

    let assetIssuer: string | null = env.STELLAR_USD_ASSET_ISSUER || null;
    try {
      const anchor = await ensureAnchorReady();
      assetIssuer = anchor.assetIssuer;
    } catch {
      // Keep null if Stellar unreachable
    }

    const payload: RiderDashboardDTO = {
      rider: toRiderDTO(rider),
      fxRateKesPerUsd: env.FX_RATE_KES_PER_USD,
      todayEarningsKes: Math.round(todayEarningsKes),
      totalEarningsKes: Math.round(totalEarningsKes),
      vaultBalanceUsd,
      vaultBalanceKesApprox,
      onChainUsdBalance,
      pendingSweepsCount,
      creditHealth,
      recentActivity,
      stellarNetwork: env.STELLAR_MODE,
      usdAssetCode: env.STELLAR_USD_ASSET_CODE || 'USD',
      usdAssetIssuer: assetIssuer,
    };

    return payload;
  });

  // Update Auto-Sweep rule (percentage, min fare threshold, pause/resume)
  app.patch('/api/riders/:id/sweep-rule', async (req, reply) => {
    const { id } = req.params as { id: string };
    const parsed = sweepRuleSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: 'Invalid sweep rule values' });
    }

    const rider = await prisma.rider.findUnique({ where: { id } });
    if (!rider) return reply.status(404).send({ error: 'Rider not found' });

    const rule = await prisma.autoSweepRule.upsert({
      where: { riderId: id },
      update: parsed.data,
      create: {
        riderId: id,
        percentage: parsed.data.percentage ?? 10,
        minFareKes: parsed.data.minFareKes ?? 50,
        enabled: parsed.data.enabled ?? true,
      },
    });

    return {
      sweepRule: {
        id: rule.id,
        riderId: rule.riderId,
        percentage: rule.percentage,
        minFareKes: rule.minFareKes,
        enabled: rule.enabled,
        updatedAt: rule.updatedAt.toISOString(),
      },
    };
  });

  // Reconcile pending/failed sweeps & verify Stellar on-chain balance
  app.post('/api/riders/:id/reconcile', async (req, reply) => {
    const { id } = req.params as { id: string };
    try {
      const report = await reconcileRiderVault(id);
      return report;
    } catch (err) {
      return reply.status(404).send({ error: (err as Error).message });
    }
  });
}
