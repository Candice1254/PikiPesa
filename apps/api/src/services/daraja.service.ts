import crypto from 'crypto';
import { env } from '../config/env';
import { normalizeKenyanPhone } from '@pikipesa/shared';

export interface StkPushRequest {
  customerPhone: string;
  amountKes: number;
  accountReference: string; // e.g. rider's mpesaTillRef
  transactionDesc: string;
}

export interface StkPushResponse {
  mode: string;
  checkoutRequestId: string;
  merchantRequestId: string;
  responseCode: string;
  customerMessage: string;
}

export interface ParsedStkCallback {
  checkoutRequestId: string;
  resultCode: number;
  resultDesc: string;
  amountKes?: number;
  mpesaReceiptNumber?: string;
  payerPhone?: string;
}

export interface ParsedC2BConfirmation {
  mpesaReceiptNumber: string;
  amountKes: number;
  billRefNumber: string; // maps to rider.mpesaTillRef or phone
  payerPhone: string;
  firstName?: string;
}

let cachedToken: { token: string; expiresAt: number } | null = null;

function getDarajaBaseUrl(): string {
  return env.DARAJA_MODE === 'daraja_production'
    ? 'https://api.safaricom.co.ke'
    : 'https://sandbox.safaricom.co.ke';
}

function formatDarajaTimestamp(date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return (
    date.getFullYear().toString() +
    pad(date.getMonth() + 1) +
    pad(date.getDate()) +
    pad(date.getHours()) +
    pad(date.getMinutes()) +
    pad(date.getSeconds())
  );
}

export function generateMockMpesaReceipt(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.randomBytes(8);
  let suffix = '';
  for (let i = 0; i < 8; i++) {
    suffix += alphabet[bytes[i] % alphabet.length];
  }
  return `PK${suffix}`;
}

export async function getDarajaAccessToken(): Promise<string> {
  if (cachedToken && cachedToken.expiresAt > Date.now() + 30_000) {
    return cachedToken.token;
  }
  if (!env.DARAJA_CONSUMER_KEY || !env.DARAJA_CONSUMER_SECRET) {
    throw new Error('DARAJA_CONSUMER_KEY and DARAJA_CONSUMER_SECRET are required for live Daraja mode');
  }

  const credentials = Buffer.from(
    `${env.DARAJA_CONSUMER_KEY}:${env.DARAJA_CONSUMER_SECRET}`,
  ).toString('base64');

  const res = await fetch(
    `${getDarajaBaseUrl()}/oauth/v1/generate?grant_type=client_credentials`,
    {
      method: 'GET',
      headers: { Authorization: `Basic ${credentials}` },
    },
  );

  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Daraja OAuth failed (${res.status}): ${body}`);
  }

  const data = (await res.json()) as { access_token: string; expires_in: string };
  const ttlSec = Number(data.expires_in) || 3500;
  cachedToken = {
    token: data.access_token,
    expiresAt: Date.now() + ttlSec * 1000,
  };
  return data.access_token;
}

/**
 * Initiates a Lipa Na M-Pesa Online STK Push (real Daraja or sandbox simulator).
 */
export async function initiateStkPush(req: StkPushRequest): Promise<StkPushResponse> {
  const phone = normalizeKenyanPhone(req.customerPhone);
  const amount = Math.max(1, Math.round(req.amountKes));

  if (env.DARAJA_MODE === 'sandbox_simulator') {
    const id = crypto.randomBytes(6).toString('hex').toUpperCase();
    return {
      mode: 'sandbox_simulator',
      checkoutRequestId: `ws_CO_SIM_${id}`,
      merchantRequestId: `MR_SIM_${id}`,
      responseCode: '0',
      customerMessage: `Simulated M-Pesa prompt sent to ${phone} for KES ${amount}`,
    };
  }

  const token = await getDarajaAccessToken();
  const timestamp = formatDarajaTimestamp();
  const password = Buffer.from(
    `${env.DARAJA_SHORTCODE}${env.DARAJA_PASSKEY}${timestamp}`,
  ).toString('base64');

  const payload = {
    BusinessShortCode: env.DARAJA_SHORTCODE,
    Password: password,
    Timestamp: timestamp,
    TransactionType: 'CustomerPayBillOnline',
    Amount: amount,
    PartyA: phone,
    PartyB: env.DARAJA_SHORTCODE,
    PhoneNumber: phone,
    CallBackURL: `${env.DARAJA_CALLBACK_BASE_URL.replace(/\/$/, '')}/api/daraja/stk-callback`,
    AccountReference: req.accountReference.slice(0, 12),
    TransactionDesc: req.transactionDesc.slice(0, 13),
  };

  const res = await fetch(`${getDarajaBaseUrl()}/mpesa/stkpush/v1/processrequest`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });

  const data = (await res.json()) as Record<string, string>;
  if (!res.ok || data.ResponseCode !== '0') {
    throw new Error(data.errorMessage || data.ResponseDescription || 'Daraja STK Push failed');
  }

  return {
    mode: env.DARAJA_MODE,
    checkoutRequestId: data.CheckoutRequestID,
    merchantRequestId: data.MerchantRequestID,
    responseCode: data.ResponseCode,
    customerMessage: data.CustomerMessage || 'Prompt sent to customer phone',
  };
}

/**
 * Registers C2B Validation & Confirmation URLs on Safaricom Daraja.
 */
export async function registerC2BUrls(): Promise<Record<string, unknown>> {
  const baseUrl = env.DARAJA_CALLBACK_BASE_URL.replace(/\/$/, '');
  const validationUrl = `${baseUrl}/api/daraja/c2b/validation`;
  const confirmationUrl = `${baseUrl}/api/daraja/c2b/confirmation`;

  if (env.DARAJA_MODE === 'sandbox_simulator') {
    return {
      mode: 'sandbox_simulator',
      ResponseDescription: 'Success (simulated C2B URL registration)',
      ShortCode: env.DARAJA_C2B_SHORTCODE,
      ValidationURL: validationUrl,
      ConfirmationURL: confirmationUrl,
    };
  }

  const token = await getDarajaAccessToken();
  const res = await fetch(`${getDarajaBaseUrl()}/mpesa/c2b/v2/registerurl`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      ShortCode: env.DARAJA_C2B_SHORTCODE,
      ResponseType: 'Completed',
      ConfirmationURL: confirmationUrl,
      ValidationURL: validationUrl,
    }),
  });

  const data = (await res.json()) as Record<string, unknown>;
  if (!res.ok) {
    throw new Error(`Daraja C2B registration failed: ${JSON.stringify(data)}`);
  }
  return data;
}

/**
 * Parses standard Safaricom Daraja STK Push callback payload.
 */
export function parseStkCallback(body: any): ParsedStkCallback {
  const cb = body?.Body?.stkCallback;
  if (!cb || !cb.CheckoutRequestID) {
    throw new Error('Invalid Daraja STK callback payload');
  }

  const items: Array<{ Name: string; Value?: string | number }> =
    cb.CallbackMetadata?.Item ?? [];

  const findVal = (name: string) => items.find((i) => i.Name === name)?.Value;
  const amountRaw = findVal('Amount');
  const receiptRaw = findVal('MpesaReceiptNumber');
  const phoneRaw = findVal('PhoneNumber');

  return {
    checkoutRequestId: String(cb.CheckoutRequestID),
    resultCode: Number(cb.ResultCode),
    resultDesc: String(cb.ResultDesc ?? ''),
    amountKes: amountRaw !== undefined ? Number(amountRaw) : undefined,
    mpesaReceiptNumber: receiptRaw ? String(receiptRaw) : undefined,
    payerPhone: phoneRaw ? String(phoneRaw) : undefined,
  };
}

/**
 * Parses standard Safaricom Daraja C2B Confirmation payload.
 */
export function parseC2BConfirmation(body: any): ParsedC2BConfirmation {
  if (!body?.TransID || !body?.TransAmount) {
    throw new Error('Invalid Daraja C2B confirmation payload');
  }

  return {
    mpesaReceiptNumber: String(body.TransID),
    amountKes: Number(body.TransAmount),
    billRefNumber: String(body.BillRefNumber ?? '').trim(),
    payerPhone: String(body.MSISDN ?? '254700000000'),
    firstName: body.FirstName ? String(body.FirstName) : undefined,
  };
}
