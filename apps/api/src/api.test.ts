import test from 'node:test';
import assert from 'node:assert/strict';
import { Keypair } from '@stellar/stellar-sdk';

// Run tests in deterministic simulated Stellar mode so tests are fast & offline-safe
process.env.NODE_ENV = 'test';
process.env.STELLAR_MODE = 'simulated';
process.env.DARAJA_MODE = 'sandbox_simulator';
process.env.DATABASE_URL = 'file:./pikipesa.test.db';

import { buildServer } from './server';
import { prisma } from './db/prisma';

test('PikiPesa end-to-end API flow (Onboarding -> Daraja C2B/STK -> Auto-Sweep -> USSD -> Evidence)', async (t) => {
  const app = buildServer();

  t.after(async () => {
    await app.close();
    await prisma.$disconnect();
  });

  // Clean slate for test DB
  await prisma.notificationLog.deleteMany();
  await prisma.vaultSettlement.deleteMany();
  await prisma.fareTransaction.deleteMany();
  await prisma.autoSweepRule.deleteMany();
  await prisma.rider.deleteMany();
  await prisma.stage.deleteMany();

  const riderKeypair = Keypair.random();

  // 1. KYC-lite onboarding
  const onboardRes = await app.inject({
    method: 'POST',
    url: '/api/riders/onboard',
    payload: {
      fullName: 'James Mwangi',
      phoneNumber: '0722111222',
      nationalId: '29876543',
      bikePlate: 'KMFX 890C',
      stageName: 'Kasarani Equity Stage',
      sweepPercentage: 10,
      stellarPublicKey: riderKeypair.publicKey(),
    },
  });

  assert.equal(onboardRes.statusCode, 201);
  const onboardJson = onboardRes.json();
  const riderId = onboardJson.rider.id;
  const tillRef = onboardJson.rider.mpesaTillRef;
  assert.equal(onboardJson.rider.phoneNumber, '254722111222');
  assert.equal(onboardJson.rider.nationalIdMasked, '****6543');
  assert.equal(onboardJson.rider.stellarPublicKey, riderKeypair.publicKey());

  // 2. Daraja C2B Confirmation webhook triggers 10% auto-sweep
  const c2bPayload = {
    TransID: 'UA91TEST01',
    TransAmount: '500',
    BillRefNumber: tillRef,
    MSISDN: '254700999888',
    FirstName: 'Grace',
  };
  const c2bRes = await app.inject({
    method: 'POST',
    url: '/api/daraja/c2b/confirmation',
    payload: c2bPayload,
  });
  assert.equal(c2bRes.statusCode, 200);
  assert.equal(c2bRes.json().duplicate, false);
  assert.equal(c2bRes.json().settlementStatus, 'SETTLED');

  // 3. Idempotency check: re-sending exact same C2B receipt must NOT double credit
  const dupRes = await app.inject({
    method: 'POST',
    url: '/api/daraja/c2b/confirmation',
    payload: c2bPayload,
  });
  assert.equal(dupRes.statusCode, 200);
  assert.equal(dupRes.json().duplicate, true);

  // 4. Update auto-sweep rule to 20%
  const ruleRes = await app.inject({
    method: 'PATCH',
    url: `/api/riders/${riderId}/sweep-rule`,
    payload: { percentage: 20, enabled: true },
  });
  assert.equal(ruleRes.statusCode, 200);
  assert.equal(ruleRes.json().sweepRule.percentage, 20);

  // 5. STK Push in sandbox simulator mode triggers 20% auto-sweep on KES 300
  const stkRes = await app.inject({
    method: 'POST',
    url: '/api/daraja/stk-push',
    payload: {
      riderId,
      customerPhone: '0711333444',
      amountKes: 300,
      description: 'CBD Trip',
    },
  });
  assert.equal(stkRes.statusCode, 200);
  assert.equal(stkRes.json().settledImmediately, true);
  assert.equal(stkRes.json().settlement.sweepPercentage, 20);
  assert.equal(stkRes.json().settlement.sweptKes, 60);

  // 6. Verify Dashboard totals (500 + 300 = 800 KES, swept 50 + 60 = 110 KES)
  const dashRes = await app.inject({
    method: 'GET',
    url: `/api/riders/${riderId}/dashboard`,
  });
  assert.equal(dashRes.statusCode, 200);
  const dash = dashRes.json();
  assert.equal(dash.totalEarningsKes, 800);
  assert.equal(dash.recentActivity.length, 2);
  assert.ok(dash.vaultBalanceUsd > 0.8 && dash.vaultBalanceUsd < 0.9);
  assert.ok(dash.creditHealth.score >= 400);

  // 7. USSD fallback menu check (*384*745#)
  const ussdRoot = await app.inject({
    method: 'POST',
    url: '/api/ussd/callback',
    payload: { sessionId: 'S1', phoneNumber: '254722111222', text: '' },
  });
  assert.equal(ussdRoot.statusCode, 200);
  assert.match(ussdRoot.body, /^CON PikiPesa/);

  const ussdBal = await app.inject({
    method: 'POST',
    url: '/api/ussd/callback',
    payload: { sessionId: 'S1', phoneNumber: '254722111222', text: '1' },
  });
  assert.equal(ussdBal.statusCode, 200);
  assert.match(ussdBal.body, /^END PikiPesa Dollar Vault/);

  // 8. Ambassador Pilot Evidence export
  const evRes = await app.inject({
    method: 'GET',
    url: '/api/pilot/evidence',
  });
  assert.equal(evRes.statusCode, 200);
  const ev = evRes.json();
  assert.equal(ev.summary.ridersCount, 1);
  assert.equal(ev.summary.totalConfirmedFares, 2);
  assert.equal(ev.anonymizedLedger.length, 2);
});
