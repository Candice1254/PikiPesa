import Fastify from 'fastify';
import cors from '@fastify/cors';
import { env } from './config/env';
import { riderRoutes } from './routes/riders.routes';
import { darajaRoutes } from './routes/daraja.routes';
import { ussdRoutes } from './routes/ussd.routes';
import { stageRoutes } from './routes/stages.routes';
import { ensureAnchorReady } from './services/stellar.service';

export function buildServer() {
  const app = Fastify({
    logger: env.NODE_ENV !== 'test',
  });

  // Accept application/x-www-form-urlencoded (used by Africa's Talking USSD webhooks)
  app.addContentTypeParser(
    'application/x-www-form-urlencoded',
    { parseAs: 'string' },
    (_req, body, done) => {
      try {
        const params = new URLSearchParams(body as string);
        const obj: Record<string, string> = {};
        params.forEach((v, k) => {
          obj[k] = v;
        });
        done(null, obj);
      } catch (err) {
        done(err as Error);
      }
    },
  );

  app.register(cors, { origin: true });

  app.get('/health', async () => ({
    status: 'ok',
    service: 'pikipesa-api',
    darajaMode: env.DARAJA_MODE,
    stellarMode: env.STELLAR_MODE,
    fxRateKesPerUsd: env.FX_RATE_KES_PER_USD,
    timestamp: new Date().toISOString(),
  }));

  app.register(riderRoutes);
  app.register(darajaRoutes);
  app.register(ussdRoutes);
  app.register(stageRoutes);

  return app;
}

async function start() {
  const app = buildServer();

  // Warm up Stellar Anchor asynchronously so first auto-sweep is fast
  ensureAnchorReady()
    .then((anchor) => {
      app.log.info(
        {
          mode: anchor.mode,
          assetCode: anchor.assetCode,
          assetIssuer: anchor.assetIssuer,
        },
        'Stellar USD Anchor rail ready',
      );
    })
    .catch((err) => {
      app.log.warn({ err }, 'Stellar anchor warm-up failed; will retry on first settlement');
    });

  await app.listen({ port: env.PORT, host: env.HOST });
}

if (require.main === module) {
  start().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
