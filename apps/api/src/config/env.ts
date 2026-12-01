import 'dotenv/config';
import { z } from 'zod';

const envSchema = z.object({
  PORT: z.coerce.number().default(4000),
  HOST: z.string().default('0.0.0.0'),
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  DATABASE_URL: z.string().default('file:./pikipesa.db'),
  FX_RATE_KES_PER_USD: z.coerce.number().positive().default(129.5),

  DARAJA_MODE: z
    .enum(['sandbox_simulator', 'daraja_sandbox', 'daraja_production'])
    .default('sandbox_simulator'),
  DARAJA_CONSUMER_KEY: z.string().optional().default(''),
  DARAJA_CONSUMER_SECRET: z.string().optional().default(''),
  DARAJA_SHORTCODE: z.string().default('174379'),
  DARAJA_PASSKEY: z.string().optional().default(''),
  DARAJA_CALLBACK_BASE_URL: z.string().default('https://example.com'),
  DARAJA_C2B_SHORTCODE: z.string().default('600984'),

  STELLAR_MODE: z.enum(['testnet', 'mainnet', 'simulated']).default('testnet'),
  STELLAR_HORIZON_URL: z.string().default('https://horizon-testnet.stellar.org'),
  STELLAR_USD_ASSET_CODE: z.string().default('USD'),
  STELLAR_USD_ASSET_ISSUER: z.string().optional().default(''),
  STELLAR_TREASURY_SECRET: z.string().optional().default(''),
  STELLAR_ISSUER_SECRET: z.string().optional().default(''),

  AT_MODE: z.enum(['simulator', 'live']).default('simulator'),
  AT_USERNAME: z.string().default('sandbox'),
  AT_API_KEY: z.string().optional().default(''),
  AT_SENDER_ID: z.string().default('PikiPesa'),
});

export const env = envSchema.parse(process.env);
