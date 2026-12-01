import 'react-native-get-random-values';
import nacl from 'tweetnacl';
import { sha256 } from '@noble/hashes/sha2.js';
import AsyncStorage from '@react-native-async-storage/async-storage';

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const BASE64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

const VERSION_BYTE_PUBLIC = 6 << 3; // 'G' (48)
const VERSION_BYTE_SECRET = 18 << 3; // 'S' (144)

const VAULT_KEY_PREFIX = 'pikipesa_vault_secret_v1:';

export interface NonCustodialVaultKeypair {
  publicKey: string; // Stellar G... address
  secretKey: string; // Stellar S... seed (stays strictly on-device)
}

function crc16XModem(data: Uint8Array): number {
  let crc = 0x0000;
  for (let i = 0; i < data.length; i++) {
    crc ^= data[i] << 8;
    for (let bit = 0; bit < 8; bit++) {
      if ((crc & 0x8000) !== 0) {
        crc = ((crc << 1) ^ 0x1021) & 0xffff;
      } else {
        crc = (crc << 1) & 0xffff;
      }
    }
  }
  return crc;
}

function base32Encode(bytes: Uint8Array): string {
  let bits = 0;
  let value = 0;
  let output = '';
  for (let i = 0; i < bytes.length; i++) {
    value = (value << 8) | bytes[i];
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return output;
}

function base32Decode(str: string): Uint8Array {
  const clean = str.toUpperCase().replace(/=+$/, '');
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (let i = 0; i < clean.length; i++) {
    const idx = BASE32_ALPHABET.indexOf(clean[i]);
    if (idx === -1) throw new Error('Invalid StrKey character');
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return new Uint8Array(out);
}

function encodeStellarStrKey(versionByte: number, raw32: Uint8Array): string {
  const payload = new Uint8Array(1 + raw32.length + 2);
  payload[0] = versionByte;
  payload.set(raw32, 1);
  const checksum = crc16XModem(payload.subarray(0, 1 + raw32.length));
  // Stellar StrKey stores CRC16 in little-endian order
  payload[1 + raw32.length] = checksum & 0xff;
  payload[2 + raw32.length] = (checksum >> 8) & 0xff;
  return base32Encode(payload);
}

function decodeStellarSecretSeed(secretKey: string): Uint8Array {
  const decoded = base32Decode(secretKey);
  if (decoded.length !== 35 || decoded[0] !== VERSION_BYTE_SECRET) {
    throw new Error('Invalid Stellar secret seed');
  }
  const body = decoded.subarray(0, 33);
  const expected = crc16XModem(body);
  const actual = decoded[33] | (decoded[34] << 8);
  if (expected !== actual) {
    throw new Error('Stellar secret seed checksum mismatch');
  }
  return decoded.subarray(1, 33);
}

function bytesToBase64(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i];
    const b1 = i + 1 < bytes.length ? bytes[i + 1] : 0;
    const b2 = i + 2 < bytes.length ? bytes[i + 2] : 0;
    const triplet = (b0 << 16) | (b1 << 8) | b2;
    out += BASE64_CHARS[(triplet >> 18) & 63];
    out += BASE64_CHARS[(triplet >> 12) & 63];
    out += i + 1 < bytes.length ? BASE64_CHARS[(triplet >> 6) & 63] : '=';
    out += i + 2 < bytes.length ? BASE64_CHARS[triplet & 63] : '=';
  }
  return out;
}

function base64ToBytes(b64: string): Uint8Array {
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

function utf8ToBytes(str: string): Uint8Array {
  const out: number[] = [];
  for (let i = 0; i < str.length; i++) {
    const code = str.charCodeAt(i);
    if (code < 0x80) {
      out.push(code);
    } else if (code < 0x800) {
      out.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
    } else {
      out.push(
        0xe0 | (code >> 12),
        0x80 | ((code >> 6) & 0x3f),
        0x80 | (code & 0x3f),
      );
    }
  }
  return new Uint8Array(out);
}

function concatBytes(...chunks: Uint8Array[]): Uint8Array {
  const total = chunks.reduce((sum, c) => sum + c.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.length;
  }
  return out;
}

/**
 * Generates a standard Stellar Ed25519 keypair purely on-device.
 * The secret key never leaves the rider's phone.
 */
export function generateStellarKeypair(): NonCustodialVaultKeypair {
  const seed = new Uint8Array(32);
  (globalThis as unknown as { crypto: { getRandomValues(a: Uint8Array): Uint8Array } }).crypto.getRandomValues(seed);
  const kp = nacl.sign.keyPair.fromSeed(seed);
  return {
    publicKey: encodeStellarStrKey(VERSION_BYTE_PUBLIC, kp.publicKey),
    secretKey: encodeStellarStrKey(VERSION_BYTE_SECRET, seed),
  };
}

/**
 * Signs an unsigned Stellar TransactionEnvelope V1 XDR locally on-device
 * using the rider's Ed25519 secret seed (used for non-custodial USD trustline activation).
 */
export function signUnsignedStellarTxXdr(
  unsignedXdrBase64: string,
  networkPassphrase: string,
  secretKey: string,
): string {
  const envBytes = base64ToBytes(unsignedXdrBase64);
  if (envBytes.length < 16) {
    throw new Error('Malformed Stellar XDR');
  }
  // Verify ENVELOPE_TYPE_TX (uint32 = 2) header and empty signatures array (uint32 = 0) tail
  if (
    envBytes[0] !== 0 ||
    envBytes[1] !== 0 ||
    envBytes[2] !== 0 ||
    envBytes[3] !== 2
  ) {
    throw new Error('Expected Stellar V1 TransactionEnvelope (ENVELOPE_TYPE_TX)');
  }
  const tailOffset = envBytes.length - 4;
  if (
    envBytes[tailOffset] !== 0 ||
    envBytes[tailOffset + 1] !== 0 ||
    envBytes[tailOffset + 2] !== 0 ||
    envBytes[tailOffset + 3] !== 0
  ) {
    throw new Error('Expected unsigned transaction envelope');
  }

  const seed = decodeStellarSecretSeed(secretKey);
  const kp = nacl.sign.keyPair.fromSeed(seed);
  const txBytes = envBytes.subarray(4, tailOffset);

  const networkId = sha256(utf8ToBytes(networkPassphrase));
  const envelopeTypeTx = new Uint8Array([0, 0, 0, 2]);
  const txHash = sha256(concatBytes(networkId, envelopeTypeTx, txBytes));

  const signature = nacl.sign.detached(txHash, kp.secretKey);
  const hint = kp.publicKey.subarray(28, 32);
  const sigCount = new Uint8Array([0, 0, 0, 1]);
  const sigLen = new Uint8Array([0, 0, 0, 64]);

  const signedEnv = concatBytes(
    envBytes.subarray(0, tailOffset),
    sigCount,
    hint,
    sigLen,
    signature,
  );
  return bytesToBase64(signedEnv);
}

export async function saveLocalVaultSecret(
  publicKey: string,
  secretKey: string,
): Promise<void> {
  await AsyncStorage.setItem(`${VAULT_KEY_PREFIX}${publicKey}`, secretKey);
}

export async function getLocalVaultSecret(publicKey: string): Promise<string | null> {
  return AsyncStorage.getItem(`${VAULT_KEY_PREFIX}${publicKey}`);
}
