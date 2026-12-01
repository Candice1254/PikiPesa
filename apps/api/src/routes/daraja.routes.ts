import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { normalizeKenyanPhone } from '@pikipesa/shared';
import { env } from '../config/env';
import { prisma } from '../db/prisma';
import {
  generateMockMpesaReceipt,
  initiateStkPush,
  parseC2BConfirmation,
  parseStkCallback,
  registerC2BUrls,
} from '../services/daraja.service';
import { processConfirmedFareAndSweep } from '../services/autosweep.service';

const stkPushBodySchema = z.object({
  riderId: z.string().min(1),
  customerPhone: z.string().min(9).max(20),
  amountKes: z.number().positive().max(150000),
  description: z.string().max(40).optional(),
  autoConfirmInSandbox: z.boolean().optional().default(true),
});

const simulateFareSchema = z.object({
  riderId: z.string().min(1),
  customerPhone: z.string().optional().default('254712345678'),
  amountKes: z.number().positive().max(150000),
  channel: z.enum(['C2B', 'STK_PUSH', 'SIMULATED_C2B']).optional().default('C2B'),
});

export async function darajaRoutes(app: FastifyInstance) {
  // 1. Trigger M-Pesa STK Push (works in both sandbox_simulator and live Daraja modes)
  app.post('/api/daraja/stk-push', async (req, reply) => {
    const parsed = stkPushBodySchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.status(400).send({
        error: 'Invalid STK Push request',
        details: parsed.error.flatten().fieldErrors,
      });
    }

    const { riderId, customerPhone, amountKes, description, autoConfirmInSandbox } = parsed.data;
    const rider = await prisma.rider.findUnique({ where: { id: riderId } });
    if (!rider) return reply.status(404).send({ error: 'Rider not found' });

    let normalizedCustomer: string;
    try {
      normalizedCustomer = normalizeKenyanPhone(customerPhone);
    } catch (err) {
      return reply.status(400).send({ error: (err as Error).message });
    }

    const stkRes = await initiateStkPush({
      customerPhone: normalizedCustomer,
      amountKes,
      accountReference: rider.mpesaTillRef,
      transactionDesc: description || 'Boda Fare',
    });

    const pendingReceipt = `PENDING_${stkRes.checkoutRequestId}`;
    await prisma.fareTransaction.create({
      data: {
        riderId: rider.id,
        channel: 'STK_PUSH',
        mpesaReceiptNumber: pendingReceipt,
        checkoutRequestId: stkRes.checkoutRequestId,
        payerPhone: normalizedCustomer,
        amountKes,
        status: 'PENDING',
        description: description || 'Boda Fare (STK Push)',
      },
    });

    // In sandbox_simulator mode, automatically confirm via the exact same Daraja callback parser
    let simulatedSettlement = null;
    if (env.DARAJA_MODE === 'sandbox_simulator' && autoConfirmInSandbox) {
      const receipt = generateMockMpesaReceipt();
      await prisma.fareTransaction.update({
        where: { checkoutRequestId: stkRes.checkoutRequestId },
        data: { mpesaReceiptNumber: receipt },
      });
      const result = await processConfirmedFareAndSweep({
        riderId: rider.id,
        channel: 'STK_PUSH',
        mpesaReceiptNumber: receipt,
        checkoutRequestId: stkRes.checkoutRequestId,
        payerPhone: normalizedCustomer,
        amountKes,
        description: description || 'Boda Fare (STK Push)',
        rawPayload: { simulated: true, checkoutRequestId: stkRes.checkoutRequestId },
      });
      simulatedSettlement = result;
    }

    return {
      stk: stkRes,
      settledImmediately: Boolean(simulatedSettlement),
      fare: simulatedSettlement?.fare ?? null,
      settlement: simulatedSettlement?.settlement ?? null,
    };
  });

  // 2. Real Safaricom Daraja STK Push Callback webhook
  app.post('/api/daraja/stk-callback', async (req, reply) => {
    try {
      const parsed = parseStkCallback(req.body);
      const pendingFare = await prisma.fareTransaction.findUnique({
        where: { checkoutRequestId: parsed.checkoutRequestId },
      });

      if (!pendingFare) {
        req.log.warn({ checkoutRequestId: parsed.checkoutRequestId }, 'Unknown STK callback');
        return reply.send({ ResultCode: 0, ResultDesc: 'Accepted' });
      }

      if (parsed.resultCode !== 0) {
        await prisma.fareTransaction.update({
          where: { id: pendingFare.id },
          data: { status: 'FAILED', rawPayload: JSON.stringify(req.body) },
        });
        return reply.send({ ResultCode: 0, ResultDesc: 'Failure recorded' });
      }

      const receipt = parsed.mpesaReceiptNumber || generateMockMpesaReceipt();
      await prisma.fareTransaction.update({
        where: { id: pendingFare.id },
        data: { mpesaReceiptNumber: receipt },
      });

      await processConfirmedFareAndSweep({
        riderId: pendingFare.riderId,
        channel: 'STK_PUSH',
        mpesaReceiptNumber: receipt,
        checkoutRequestId: parsed.checkoutRequestId,
        payerPhone: parsed.payerPhone || pendingFare.payerPhone,
        amountKes: parsed.amountKes ?? pendingFare.amountKes,
        rawPayload: req.body,
      });

      return reply.send({ ResultCode: 0, ResultDesc: 'Accepted' });
    } catch (err) {
      req.log.error({ err }, 'STK callback processing error');
      return reply.status(400).send({ ResultCode: 1, ResultDesc: (err as Error).message });
    }
  });

  // 3. Register C2B Validation & Confirmation URLs with Safaricom Daraja
  app.post('/api/daraja/c2b/register', async (_req, reply) => {
    try {
      const result = await registerC2BUrls();
      return { ok: true, result };
    } catch (err) {
      return reply.status(502).send({ error: (err as Error).message });
    }
  });

  // 4. Real Safaricom Daraja C2B Validation webhook
  app.post('/api/daraja/c2b/validation', async (req) => {
    const body = req.body as Record<string, unknown>;
    const billRef = String(body?.BillRefNumber ?? '').trim().toUpperCase();
    const rider = await prisma.rider.findFirst({
      where: {
        OR: [{ mpesaTillRef: billRef }, { phoneNumber: billRef }],
      },
    });
    if (!rider) {
      return { ResultCode: 'C2B00012', ResultDesc: 'Rejected - Unknown PikiPesa Till Ref' };
    }
    return { ResultCode: 0, ResultDesc: 'Accepted' };
  });

  // 5. Real Safaricom Daraja C2B Confirmation webhook
  app.post('/api/daraja/c2b/confirmation', async (req, reply) => {
    try {
      const parsed = parseC2BConfirmation(req.body);
      const refUpper = parsed.billRefNumber.toUpperCase();

      const rider = await prisma.rider.findFirst({
        where: {
          OR: [
            { mpesaTillRef: refUpper },
            { phoneNumber: parsed.billRefNumber },
          ],
        },
      });

      if (!rider) {
        return reply.status(404).send({
          ResultCode: 1,
          ResultDesc: `No rider matched BillRefNumber ${parsed.billRefNumber}`,
        });
      }

      const result = await processConfirmedFareAndSweep({
        riderId: rider.id,
        channel: 'C2B',
        mpesaReceiptNumber: parsed.mpesaReceiptNumber,
        payerPhone: parsed.payerPhone,
        amountKes: parsed.amountKes,
        description: parsed.firstName ? `C2B Fare from ${parsed.firstName}` : 'M-Pesa Till Fare',
        rawPayload: req.body,
      });

      return {
        ResultCode: 0,
        ResultDesc: 'Accepted',
        duplicate: result.duplicate,
        settlementStatus: result.settlement?.status ?? 'SKIPPED',
      };
    } catch (err) {
      return reply.status(400).send({ ResultCode: 1, ResultDesc: (err as Error).message });
    }
  });

  // 6. Sandbox / Demo Fare Trigger (simulates a passenger paying rider's M-Pesa Till via C2B)
  app.post('/api/daraja/simulate-fare', async (req, reply) => {
    if (env.DARAJA_MODE === 'daraja_production') {
      return reply.status(403).send({ error: 'Fare simulation is disabled in production mode' });
    }

    const parsed = simulateFareSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: 'Invalid fare simulation request' });
    }

    const { riderId, customerPhone, amountKes, channel } = parsed.data;
    const rider = await prisma.rider.findUnique({ where: { id: riderId } });
    if (!rider) return reply.status(404).send({ error: 'Rider not found' });

    let normalizedPayer = '254712345678';
    try {
      normalizedPayer = normalizeKenyanPhone(customerPhone);
    } catch {
      // keep default test passenger number
    }

    const receipt = generateMockMpesaReceipt();
    const result = await processConfirmedFareAndSweep({
      riderId: rider.id,
      channel,
      mpesaReceiptNumber: receipt,
      payerPhone: normalizedPayer,
      amountKes,
      description: 'Passenger M-Pesa Till Fare',
      rawPayload: {
        simulated: true,
        TransID: receipt,
        BillRefNumber: rider.mpesaTillRef,
        TransAmount: amountKes,
        MSISDN: normalizedPayer,
      },
    });

    return {
      ok: true,
      fare: result.fare,
      settlement: result.settlement,
    };
  });
}
