import crypto from 'crypto';
import {
  Asset,
  Claimant,
  Horizon,
  Keypair,
  Memo,
  Networks,
  Operation,
  StrKey,
  Transaction,
  TransactionBuilder,
} from '@stellar/stellar-sdk';
import { env } from '../config/env';
import { prisma } from '../db/prisma';

export interface AnchorConfig {
  mode: 'testnet' | 'mainnet' | 'simulated';
  assetCode: string;
  assetIssuer: string;
  treasuryPublicKey: string;
  treasurySecret: string;
}

export interface SettlementResult {
  status: 'SETTLED' | 'CLAIMABLE';
  stellarTxHash: string;
  stellarClaimableId: string | null;
  explorerUrl: string | null;
  assetCode: string;
  assetIssuer: string;
}

let cachedAnchor: AnchorConfig | null = null;
let anchorInitPromise: Promise<AnchorConfig> | null = null;

function getNetworkPassphrase(): string {
  return env.STELLAR_MODE === 'mainnet' ? Networks.PUBLIC : Networks.TESTNET;
}

function getHorizonServer(): Horizon.Server {
  const url =
    env.STELLAR_MODE === 'mainnet'
      ? env.STELLAR_HORIZON_URL || 'https://horizon.stellar.org'
      : env.STELLAR_HORIZON_URL || 'https://horizon-testnet.stellar.org';
  return new Horizon.Server(url);
}

export function getExplorerTxUrl(txHash: string | null): string | null {
  if (!txHash || env.STELLAR_MODE === 'simulated') return null;
  const network = env.STELLAR_MODE === 'mainnet' ? 'public' : 'testnet';
  return `https://stellar.expert/explorer/${network}/tx/${txHash}`;
}

export function isValidStellarPublicKey(pubKey: string): boolean {
  try {
    return StrKey.isValidEd25519PublicKey(pubKey);
  } catch {
    return false;
  }
}

async function fundViaFriendbot(publicKey: string): Promise<void> {
  const res = await fetch(`https://friendbot.stellar.org?addr=${encodeURIComponent(publicKey)}`);
  if (!res.ok) {
    const body = await res.text();
    // Already funded accounts return 400 with "createAccountAlreadyExist"
    if (body.includes('createAccountAlreadyExist')) return;
    throw new Error(`Friendbot funding failed (${res.status}): ${body}`);
  }
}

async function getConfigValue(key: string): Promise<string | null> {
  const row = await prisma.systemConfig.findUnique({ where: { key } });
  return row?.value ?? null;
}

async function setConfigValue(key: string, value: string): Promise<void> {
  await prisma.systemConfig.upsert({
    where: { key },
    update: { value },
    create: { key, value },
  });
}

/**
 * Ensures the PikiPesa Stellar USD Anchor/Treasury is initialized.
 * - On mainnet: uses configured STELLAR_TREASURY_SECRET & STELLAR_USD_ASSET_ISSUER.
 * - On testnet: uses env keys if provided, or auto-bootstraps a real Testnet USD Anchor
 *   (Issuer + Distribution/Treasury funded via Friendbot with 100,000 USD minted) and persists it.
 * - In simulated mode: returns deterministic mock anchor config.
 */
export async function ensureAnchorReady(): Promise<AnchorConfig> {
  if (cachedAnchor) return cachedAnchor;
  if (anchorInitPromise) return anchorInitPromise;

  anchorInitPromise = (async () => {
    const assetCode = env.STELLAR_USD_ASSET_CODE || 'USD';

    if (env.STELLAR_MODE === 'simulated') {
      const kp = Keypair.random();
      cachedAnchor = {
        mode: 'simulated',
        assetCode,
        assetIssuer: env.STELLAR_USD_ASSET_ISSUER || kp.publicKey(),
        treasuryPublicKey: kp.publicKey(),
        treasurySecret: kp.secret(),
      };
      return cachedAnchor;
    }

    if (env.STELLAR_MODE === 'mainnet') {
      if (!env.STELLAR_TREASURY_SECRET || !env.STELLAR_USD_ASSET_ISSUER) {
        throw new Error(
          'Mainnet mode requires STELLAR_TREASURY_SECRET and STELLAR_USD_ASSET_ISSUER in .env',
        );
      }
      const treasury = Keypair.fromSecret(env.STELLAR_TREASURY_SECRET);
      cachedAnchor = {
        mode: 'mainnet',
        assetCode,
        assetIssuer: env.STELLAR_USD_ASSET_ISSUER,
        treasuryPublicKey: treasury.publicKey(),
        treasurySecret: treasury.secret(),
      };
      return cachedAnchor;
    }

    // Testnet mode: check env first, then persisted SystemConfig, else bootstrap on Stellar Testnet
    if (env.STELLAR_TREASURY_SECRET && env.STELLAR_USD_ASSET_ISSUER) {
      const treasury = Keypair.fromSecret(env.STELLAR_TREASURY_SECRET);
      cachedAnchor = {
        mode: 'testnet',
        assetCode,
        assetIssuer: env.STELLAR_USD_ASSET_ISSUER,
        treasuryPublicKey: treasury.publicKey(),
        treasurySecret: treasury.secret(),
      };
      return cachedAnchor;
    }

    const savedTreasury = await getConfigValue('STELLAR_TESTNET_TREASURY_SECRET');
    const savedIssuerPub = await getConfigValue('STELLAR_TESTNET_ASSET_ISSUER');
    const server = getHorizonServer();

    if (savedTreasury && savedIssuerPub) {
      try {
        const treasury = Keypair.fromSecret(savedTreasury);
        await server.loadAccount(treasury.publicKey());
        cachedAnchor = {
          mode: 'testnet',
          assetCode,
          assetIssuer: savedIssuerPub,
          treasuryPublicKey: treasury.publicKey(),
          treasurySecret: treasury.secret(),
        };
        return cachedAnchor;
      } catch {
        // Testnet reset or expired account — re-bootstrap cleanly below
      }
    }

    const issuerKp = env.STELLAR_ISSUER_SECRET
      ? Keypair.fromSecret(env.STELLAR_ISSUER_SECRET)
      : Keypair.random();
    const treasuryKp = Keypair.random();

    await Promise.all([
      fundViaFriendbot(issuerKp.publicKey()),
      fundViaFriendbot(treasuryKp.publicKey()),
    ]);

    const usdAsset = new Asset(assetCode, issuerKp.publicKey());

    // 1. Treasury establishes trustline to Anchor USD asset
    const treasuryAccount = await server.loadAccount(treasuryKp.publicKey());
    const trustTx = new TransactionBuilder(treasuryAccount, {
      fee: '1000',
      networkPassphrase: Networks.TESTNET,
    })
      .addOperation(Operation.changeTrust({ asset: usdAsset }))
      .setTimeout(60)
      .build();
    trustTx.sign(treasuryKp);
    await server.submitTransaction(trustTx);

    // 2. Issuer mints 100,000 Testnet USD to Treasury distribution account
    const issuerAccount = await server.loadAccount(issuerKp.publicKey());
    const mintTx = new TransactionBuilder(issuerAccount, {
      fee: '1000',
      networkPassphrase: Networks.TESTNET,
    })
      .addOperation(
        Operation.payment({
          destination: treasuryKp.publicKey(),
          asset: usdAsset,
          amount: '100000.0000000',
        }),
      )
      .addMemo(Memo.text('PIKIPESA_ANCHOR_INIT'))
      .setTimeout(60)
      .build();
    mintTx.sign(issuerKp);
    await server.submitTransaction(mintTx);

    await setConfigValue('STELLAR_TESTNET_ISSUER_SECRET', issuerKp.secret());
    await setConfigValue('STELLAR_TESTNET_ASSET_ISSUER', issuerKp.publicKey());
    await setConfigValue('STELLAR_TESTNET_TREASURY_SECRET', treasuryKp.secret());

    cachedAnchor = {
      mode: 'testnet',
      assetCode,
      assetIssuer: issuerKp.publicKey(),
      treasuryPublicKey: treasuryKp.publicKey(),
      treasurySecret: treasuryKp.secret(),
    };
    return cachedAnchor;
  })();

  try {
    return await anchorInitPromise;
  } finally {
    anchorInitPromise = null;
  }
}

async function hasUsdTrustline(
  server: Horizon.Server,
  publicKey: string,
  assetCode: string,
  assetIssuer: string,
): Promise<{ exists: boolean; hasTrustline: boolean }> {
  try {
    const account = await server.loadAccount(publicKey);
    const found = account.balances.some(
      (b) =>
        b.asset_type !== 'native' &&
        'asset_code' in b &&
        b.asset_code === assetCode &&
        b.asset_issuer === assetIssuer,
    );
    return { exists: true, hasTrustline: found };
  } catch {
    return { exists: false, hasTrustline: false };
  }
}

/**
 * Provisions a rider's non-custodial Stellar vault account on Testnet via Friendbot
 * (or checks account state on Mainnet) without ever accessing the rider's private key.
 */
export async function provisionRiderVault(riderPublicKey: string): Promise<{
  vaultFunded: boolean;
  trustlineActive: boolean;
  assetCode: string;
  assetIssuer: string;
}> {
  if (!isValidStellarPublicKey(riderPublicKey)) {
    throw new Error('Invalid Stellar public key');
  }

  const anchor = await ensureAnchorReady();

  if (anchor.mode === 'simulated') {
    return {
      vaultFunded: true,
      trustlineActive: true,
      assetCode: anchor.assetCode,
      assetIssuer: anchor.assetIssuer,
    };
  }

  const server = getHorizonServer();
  let state = await hasUsdTrustline(server, riderPublicKey, anchor.assetCode, anchor.assetIssuer);

  if (!state.exists && anchor.mode === 'testnet') {
    await fundViaFriendbot(riderPublicKey);
    state = await hasUsdTrustline(server, riderPublicKey, anchor.assetCode, anchor.assetIssuer);
  }

  return {
    vaultFunded: state.exists,
    trustlineActive: state.hasTrustline,
    assetCode: anchor.assetCode,
    assetIssuer: anchor.assetIssuer,
  };
}

/**
 * Builds an unsigned Stellar changeTrust XDR so the rider's mobile app can sign it
 * locally with their non-custodial keypair (secret key never leaves the phone).
 */
export async function buildTrustlineXdr(riderPublicKey: string): Promise<{
  xdr: string | null;
  alreadyActive: boolean;
  networkPassphrase: string;
  assetCode: string;
  assetIssuer: string;
}> {
  const anchor = await ensureAnchorReady();
  const networkPassphrase = getNetworkPassphrase();

  if (anchor.mode === 'simulated') {
    return {
      xdr: null,
      alreadyActive: true,
      networkPassphrase,
      assetCode: anchor.assetCode,
      assetIssuer: anchor.assetIssuer,
    };
  }

  const server = getHorizonServer();
  let state = await hasUsdTrustline(server, riderPublicKey, anchor.assetCode, anchor.assetIssuer);
  if (!state.exists && anchor.mode === 'testnet') {
    await fundViaFriendbot(riderPublicKey);
    state = await hasUsdTrustline(server, riderPublicKey, anchor.assetCode, anchor.assetIssuer);
  }

  if (state.hasTrustline) {
    return {
      xdr: null,
      alreadyActive: true,
      networkPassphrase,
      assetCode: anchor.assetCode,
      assetIssuer: anchor.assetIssuer,
    };
  }

  const account = await server.loadAccount(riderPublicKey);
  const usdAsset = new Asset(anchor.assetCode, anchor.assetIssuer);
  const tx = new TransactionBuilder(account, {
    fee: '1000',
    networkPassphrase,
  })
    .addOperation(Operation.changeTrust({ asset: usdAsset }))
    .setTimeout(300)
    .build();

  return {
    xdr: tx.toXDR(),
    alreadyActive: false,
    networkPassphrase,
    assetCode: anchor.assetCode,
    assetIssuer: anchor.assetIssuer,
  };
}

/**
 * Submits a rider-signed Stellar transaction XDR (such as a changeTrust transaction).
 */
export async function submitSignedXdr(signedXdr: string): Promise<{
  txHash: string;
  explorerUrl: string | null;
}> {
  if (env.STELLAR_MODE === 'simulated') {
    const hash = crypto.randomBytes(32).toString('hex');
    return { txHash: hash, explorerUrl: null };
  }

  const server = getHorizonServer();
  const tx = new Transaction(signedXdr, getNetworkPassphrase());
  const res = await server.submitTransaction(tx);
  return {
    txHash: res.hash,
    explorerUrl: getExplorerTxUrl(res.hash),
  };
}

/**
 * Settles swept USD directly to the rider's non-custodial Stellar vault.
 * - Uses direct Payment when the rider's USD trustline is active.
 * - Falls back seamlessly to a Stellar Claimable Balance for USSD/feature-phone riders
 *   who haven't signed a trustline yet, guaranteeing zero blocked savings.
 */
export async function settleUsdToVault(params: {
  riderPublicKey: string;
  usdAmount: number;
  mpesaReceiptNumber: string;
}): Promise<SettlementResult> {
  const anchor = await ensureAnchorReady();
  const amountStr = Math.max(0.0001, params.usdAmount).toFixed(7);

  if (anchor.mode === 'simulated') {
    const fakeHash = crypto.randomBytes(32).toString('hex');
    return {
      status: 'SETTLED',
      stellarTxHash: fakeHash,
      stellarClaimableId: null,
      explorerUrl: null,
      assetCode: anchor.assetCode,
      assetIssuer: anchor.assetIssuer,
    };
  }

  const server = getHorizonServer();
  const treasuryKp = Keypair.fromSecret(anchor.treasurySecret);
  const usdAsset = new Asset(anchor.assetCode, anchor.assetIssuer);
  const state = await hasUsdTrustline(
    server,
    params.riderPublicKey,
    anchor.assetCode,
    anchor.assetIssuer,
  );

  const treasuryAccount = await server.loadAccount(treasuryKp.publicKey());
  const memoText = `PKP:${params.mpesaReceiptNumber}`.slice(0, 28);

  const builder = new TransactionBuilder(treasuryAccount, {
    fee: '2000',
    networkPassphrase: getNetworkPassphrase(),
  }).addMemo(Memo.text(memoText));

  let settlementStatus: 'SETTLED' | 'CLAIMABLE' = 'SETTLED';

  if (state.exists && state.hasTrustline) {
    builder.addOperation(
      Operation.payment({
        destination: params.riderPublicKey,
        asset: usdAsset,
        amount: amountStr,
      }),
    );
  } else {
    // Non-custodial Claimable Balance owned unconditionally by the rider's public key
    settlementStatus = 'CLAIMABLE';
    builder.addOperation(
      Operation.createClaimableBalance({
        asset: usdAsset,
        amount: amountStr,
        claimants: [
          new Claimant(params.riderPublicKey, Claimant.predicateUnconditional()),
        ],
      }),
    );
  }

  const tx = builder.setTimeout(60).build();
  tx.sign(treasuryKp);
  const result = await server.submitTransaction(tx);

  return {
    status: settlementStatus,
    stellarTxHash: result.hash,
    stellarClaimableId: null,
    explorerUrl: getExplorerTxUrl(result.hash),
    assetCode: anchor.assetCode,
    assetIssuer: anchor.assetIssuer,
  };
}

/**
 * Fetches live on-chain USD balance (trustline balance + unclaimed claimable balances)
 * for reconciliation against the local ledger.
 */
export async function getOnChainUsdBalance(riderPublicKey: string): Promise<number | null> {
  if (env.STELLAR_MODE === 'simulated') return null;

  try {
    const anchor = await ensureAnchorReady();
    const server = getHorizonServer();
    let total = 0;

    try {
      const account = await server.loadAccount(riderPublicKey);
      const line = account.balances.find(
        (b) =>
          b.asset_type !== 'native' &&
          'asset_code' in b &&
          b.asset_code === anchor.assetCode &&
          b.asset_issuer === anchor.assetIssuer,
      );
      if (line) {
        total += parseFloat(line.balance);
      }
    } catch {
      // Account may not be created on-chain yet
    }

    try {
      const assetString = `${anchor.assetCode}:${anchor.assetIssuer}`;
      const claimables = await server
        .claimableBalances()
        .claimant(riderPublicKey)
        .limit(50)
        .call();
      for (const cb of claimables.records) {
        if (cb.asset === assetString) {
          total += parseFloat(cb.amount);
        }
      }
    } catch {
      // Ignore claimable lookup errors
    }

    return Math.round(total * 10000) / 10000;
  } catch {
    return null;
  }
}
