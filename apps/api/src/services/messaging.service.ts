import { env } from '../config/env';
import { prisma } from '../db/prisma';
import { formatKes, formatUsd, normalizeKenyanPhone } from '@pikipesa/shared';
import { computeCreditHealth } from './credit.service';

/**
 * Sends an SMS via Africa's Talking (or records in NotificationLog in simulator mode).
 */
export async function sendRiderSms(
  riderId: string | null,
  phoneNumber: string,
  message: string,
): Promise<{ status: string }> {
  const formattedTo = `+${phoneNumber.replace(/^\+/, '')}`;
  let status: 'SENT' | 'SIMULATED' | 'FAILED' = 'SIMULATED';

  if (env.AT_MODE === 'live' && env.AT_API_KEY) {
    try {
      const params = new URLSearchParams({
        username: env.AT_USERNAME,
        to: formattedTo,
        message,
        from: env.AT_SENDER_ID,
      });

      const endpoint =
        env.AT_USERNAME === 'sandbox'
          ? 'https://api.sandbox.africastalking.com/version1/messaging'
          : 'https://api.africastalking.com/version1/messaging';

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          apiKey: env.AT_API_KEY,
          Accept: 'application/json',
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: params.toString(),
      });

      status = res.ok ? 'SENT' : 'FAILED';
    } catch {
      status = 'FAILED';
    }
  }

  await prisma.notificationLog.create({
    data: {
      riderId,
      channel: 'SMS',
      recipient: formattedTo,
      message,
      status,
    },
  });

  return { status };
}

/**
 * Africa's Talking compatible USSD session handler (*384*745# fallback for feature phones).
 * Returns plain text prefixed with `CON ` (continue menu) or `END ` (terminate session).
 */
export async function handleUssdSession(input: {
  sessionId: string;
  phoneNumber: string;
  text: string;
}): Promise<string> {
  let normalizedPhone: string;
  try {
    normalizedPhone = normalizeKenyanPhone(input.phoneNumber);
  } catch {
    return 'END Invalid phone number format.';
  }

  const rider = await prisma.rider.findUnique({
    where: { phoneNumber: normalizedPhone },
    include: {
      sweepRule: true,
      fares: { orderBy: { createdAt: 'desc' }, take: 5, include: { settlement: true } },
      settlements: { where: { status: { in: ['SETTLED', 'CLAIMABLE'] } } },
    },
  });

  if (!rider) {
    return 'END Welcome to PikiPesa! Dial with a registered boda number or ask your stage chairperson to onboard you.';
  }

  const parts = input.text.trim() === '' ? [] : input.text.trim().split('*');
  let response: string;

  if (parts.length === 0) {
    response = [
      `CON PikiPesa - Hi ${rider.fullName.split(' ')[0]}`,
      '1. Dollar Vault Balance',
      '2. Recent Fares',
      '3. Change Auto-Save %',
      '4. Credit Health Score',
    ].join('\n');
  } else if (parts[0] === '1') {
    const vaultUsd = rider.settlements.reduce((sum, s) => sum + s.usdAmount, 0);
    const approxKes = Math.round(vaultUsd * env.FX_RATE_KES_PER_USD);
    const pct = rider.sweepRule?.enabled ? `${rider.sweepRule.percentage}%` : 'Paused';
    response = [
      'END PikiPesa Dollar Vault',
      `Saved: ${formatUsd(vaultUsd)} (~${formatKes(approxKes)})`,
      `Auto-Save: ${pct}`,
      `Till Ref: ${rider.mpesaTillRef}`,
    ].join('\n');
  } else if (parts[0] === '2') {
    if (rider.fares.length === 0) {
      response = 'END No M-Pesa fares recorded yet. Receive a fare on your PikiPesa till to start saving.';
    } else {
      const lines = rider.fares.slice(0, 3).map((f) => {
        const saved = f.settlement ? ` -> ${formatUsd(f.settlement.usdAmount)}` : '';
        return `${f.mpesaReceiptNumber}: ${formatKes(f.amountKes)}${saved}`;
      });
      response = ['END Recent Fares:', ...lines].join('\n');
    }
  } else if (parts[0] === '3') {
    if (parts.length === 1) {
      const current = rider.sweepRule?.percentage ?? 10;
      response = [
        `CON Current Auto-Save: ${current}%`,
        'Choose new save rate:',
        '1. 5%',
        '2. 10%',
        '3. 15%',
        '4. 20%',
        '5. Pause Auto-Save',
      ].join('\n');
    } else {
      const choiceMap: Record<string, { pct?: number; enabled: boolean }> = {
        '1': { pct: 5, enabled: true },
        '2': { pct: 10, enabled: true },
        '3': { pct: 15, enabled: true },
        '4': { pct: 20, enabled: true },
        '5': { enabled: false },
      };
      const pick = choiceMap[parts[1]];
      if (!pick) {
        response = 'END Invalid option. Please dial again.';
      } else {
        await prisma.autoSweepRule.upsert({
          where: { riderId: rider.id },
          update: {
            enabled: pick.enabled,
            ...(pick.pct !== undefined ? { percentage: pick.pct } : {}),
          },
          create: {
            riderId: rider.id,
            percentage: pick.pct ?? 10,
            enabled: pick.enabled,
          },
        });
        response = pick.enabled
          ? `END Auto-Save updated to ${pick.pct}% of every M-Pesa fare.`
          : 'END Auto-Save paused. You can re-enable anytime on PikiPesa.';
      }
    }
  } else if (parts[0] === '4') {
    const allFares = await prisma.fareTransaction.findMany({
      where: { riderId: rider.id, status: 'CONFIRMED' },
      include: { settlement: true },
    });
    const credit = computeCreditHealth(allFares);
    response = [
      'END PikiPesa Credit Health',
      `Score: ${credit.score}/850 (${credit.tier})`,
      `Verified Fares: ${credit.verifiedFaresCount}`,
      `SACCO Limit Est: ${formatKes(credit.eligibleSaccoLimitKes)}`,
    ].join('\n');
  } else {
    response = 'END Invalid choice. Please try again.';
  }

  await prisma.notificationLog.create({
    data: {
      riderId: rider.id,
      channel: 'USSD',
      recipient: normalizedPhone,
      message: `REQ[${input.text || 'ROOT'}] => ${response}`,
      status: 'SENT',
    },
  });

  return response;
}
