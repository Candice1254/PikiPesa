import type { FastifyInstance } from 'fastify';
import { prisma } from '../db/prisma';
import { handleUssdSession } from '../services/messaging.service';

export async function ussdRoutes(app: FastifyInstance) {
  /**
   * Africa's Talking USSD webhook (supports both form-urlencoded and JSON).
   * Responds with plain text `CON ...` or `END ...`.
   */
  app.post('/api/ussd/callback', async (req, reply) => {
    const body = (req.body || {}) as Record<string, string>;
    const sessionId = String(body.sessionId || `SIM_${Date.now()}`);
    const phoneNumber = String(body.phoneNumber || '');
    const text = String(body.text ?? '');

    const responseText = await handleUssdSession({ sessionId, phoneNumber, text });
    return reply.type('text/plain').send(responseText);
  });

  // View recent SMS / USSD notification logs for a rider (helpful for demos & evidence)
  app.get('/api/riders/:id/notifications', async (req) => {
    const { id } = req.params as { id: string };
    const logs = await prisma.notificationLog.findMany({
      where: { riderId: id },
      orderBy: { createdAt: 'desc' },
      take: 30,
    });
    return { notifications: logs };
  });
}
