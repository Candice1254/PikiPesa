const nodeCrypto = require('crypto') as { randomFillSync(arr: Uint8Array): Uint8Array };

if (!(globalThis as any).crypto) {
  (globalThis as any).crypto = {
    getRandomValues: (arr: Uint8Array) => nodeCrypto.randomFillSync(arr),
  };
}

jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(async () => null),
  setItem: jest.fn(async () => undefined),
}));

jest.mock('react-native-get-random-values', () => ({}));

import {
  generateStellarKeypair,
  signUnsignedStellarTxXdr,
} from '../src/crypto/stellarVault';

const BASE64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function toBase64(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i];
    const b1 = i + 1 < bytes.length ? bytes[i + 1] : 0;
    const b2 = i + 2 < bytes.length ? bytes[i + 2] : 0;
    const t = (b0 << 16) | (b1 << 8) | b2;
    out += BASE64_CHARS[(t >> 18) & 63];
    out += BASE64_CHARS[(t >> 12) & 63];
    out += i + 1 < bytes.length ? BASE64_CHARS[(t >> 6) & 63] : '=';
    out += i + 2 < bytes.length ? BASE64_CHARS[t & 63] : '=';
  }
  return out;
}

function fromBase64(b64: string): Uint8Array {
  const clean = b64.replace(/[^A-Za-z0-9+/=]/g, '');
  const out: number[] = [];
  for (let i = 0; i < clean.length; i += 4) {
    const c0 = BASE64_CHARS.indexOf(clean[i]);
    const c1 = BASE64_CHARS.indexOf(clean[i + 1]);
    const c2 = clean[i + 2] === '=' ? -1 : BASE64_CHARS.indexOf(clean[i + 2]);
    const c3 = clean[i + 3] === '=' ? -1 : BASE64_CHARS.indexOf(clean[i + 3]);
    out.push((c0 << 2) | (c1 >> 4));
    if (c2 !== -1) out.push(((c1 & 15) << 4) | (c2 >> 2));
    if (c3 !== -1) out.push(((c2 & 3) << 6) | c3);
  }
  return new Uint8Array(out);
}

test('generates valid 56-character Stellar Ed25519 StrKey pairs', () => {
  const kp = generateStellarKeypair();
  expect(kp.publicKey).toMatch(/^G[A-Z2-7]{55}$/);
  expect(kp.secretKey).toMatch(/^S[A-Z2-7]{55}$/);
});

test('appends a 1-signature decorated Ed25519 block to an unsigned Stellar V1 envelope', () => {
  const kp = generateStellarKeypair();
  const raw = new Uint8Array([
    0, 0, 0, 2,
    1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12,
    0, 0, 0, 0,
  ]);
  const unsignedB64 = toBase64(raw);

  const signedB64 = signUnsignedStellarTxXdr(
    unsignedB64,
    'Test SDF Network ; September 2015',
    kp.secretKey,
  );
  const signedBytes = fromBase64(signedB64);

  expect(signedBytes.length).toBe(92);
  expect(signedBytes[3]).toBe(2); // ENVELOPE_TYPE_TX
  expect(signedBytes[19]).toBe(1); // 1 signature
  expect(signedBytes[27]).toBe(64); // 64-byte Ed25519 signature
});
