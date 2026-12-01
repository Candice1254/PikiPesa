import test from 'node:test';
import assert from 'node:assert/strict';
import { Keypair, Networks, Transaction } from '@stellar/stellar-sdk';
import { buildServer } from './server';
import { prisma } from './db/prisma';

test('LIVE Stellar Testnet: Non-custodial trustline signing + Daraja C2B -> On-chain USD Payment', async (t) => {
  const app = buildServer();

  t.after(async () => {
    await app.close();
    await prisma.$disconnect();
  });

  const riderKp = Keypair.random();
  const suffix = Math.floor(100000 + Math.random() * 899999);
  const phone = `2547${suffix}12`;

  // 1. Onboard rider with ONLY their public key (secret stays client-side)
  const onboardRes = await app.inject({
    method: 'POST',
    url: '/api/riders/onboard',
    payload: {
      fullName: 'Mary Testnet Rider',
      phoneNumber: phone,
      nationalId: `31${suffix}`,
      bikePlate: `KMT${String(suffix).slice(0, 3)}Z`,
      stageName: 'Kilimani Stage',
      sweepPercentage: 10,
      stellarPublicKey: riderKp.publicKey(),
    },
  });
  assert.equal(onboardRes.statusCode, 201);
  const rider = onboardRes.json().rider;
  assert.equal(rider.vaultFunded, true);

  // 2. Request unsigned trustline XDR, sign LOCALLY with riderKp (non-custodial!), submit
  const xdrRes = await app.inject({
    method: 'POST',
    url: `/api/riders/${rider.id}/vault/trustline-xdr`,
  });
  assert.equal(xdrRes.statusCode, 200);
  const { xdr, alreadyActive } = xdrRes.json();

  if (!alreadyActive && xdr) {
    const tx = new Transaction(xdr, Networks.TESTNET);
    tx.sign(riderKp);
    const submitRes = await app.inject({
      method: 'POST',
      url: `/api/riders/${rider.id}/vault/submit-trustline`,
      payload: { signedXdr: tx.toXDR() },
    });
    assert.equal(submitRes.statusCode, 200);
    assert.ok(submitRes.json().txHash);
  }

  // 3. Simulate M-Pesa C2B Fare -> 10% auto-sweep -> direct on-chain Stellar Testnet USD Payment
  const fareRes = await app.inject({
    method: 'POST',
    url: '/api/daraja/simulate-fare',
    payload: {
      riderId: rider.id,
      amountKes: 500,
      channel: 'C2B',
    },
  });
  assert.equal(fareRes.statusCode, 200);
  const { fare, settlement } = fareRes.json();
  assert.equal(settlement.status, 'SETTLED');
  assert.ok(settlement.stellarTxHash && settlement.stellarTxHash.length === 64);

  // 4. Reconcile on-chain balance via Horizon
  const recRes = await app.inject({
    method: 'POST',
    url: `/api/riders/${rider.id}/reconcile`,
  });
  assert.equal(recRes.statusCode, 200);
  const rec = recRes.json();
  assert.equal(rec.reconciled, true);
  assert.ok(rec.onChainUsdBalance > 0);

  console.log('LIVE STELLAR TESTNET VERIFIED:', {
    mpesaReceipt: fare.mpesaReceiptNumber,
    riderPublicKey: rider.stellarPublicKey,
    usdSettled: settlement.usdAmount,
    stellarTxHash: settlement.stellarTxHash,
    explorerUrl: `https://stellar.expert/explorer/testnet/tx/${settlement.stellarTxHash}`,
    onChainUsdBalance: rec.onChainUsdBalance,
  });
});
