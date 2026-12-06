import crypto from 'node:crypto';
import express from 'express';
import { handleWhatsAppReply } from '../services/whatsappAgent.js';

const router = express.Router();

function constantTimeEqual(left, right) {
  if (typeof left !== 'string' || typeof right !== 'string') return false;
  const leftBuffer = Buffer.from(left);
  const rightBuffer = Buffer.from(right);
  return leftBuffer.length === rightBuffer.length && crypto.timingSafeEqual(leftBuffer, rightBuffer);
}

export function verifyWhatsAppSignature(rawBody, signature, appSecret) {
  if (!Buffer.isBuffer(rawBody) || typeof signature !== 'string' || !appSecret) return false;
  const expected = `sha256=${crypto.createHmac('sha256', appSecret).update(rawBody).digest('hex')}`;
  return constantTimeEqual(signature, expected);
}

router.get('/webhook', (req, res) => {
  const verifyToken = process.env.META_WHATSAPP_VERIFY_TOKEN;
  if (!verifyToken) return res.status(503).send('Webhook verification is not configured');
  const mode = req.query['hub.mode'];
  const token = req.query['hub.verify_token'];
  const challenge = req.query['hub.challenge'];
  if (mode === 'subscribe' && constantTimeEqual(token, verifyToken) && typeof challenge === 'string') {
    return res.status(200).send(challenge);
  }
  return res.sendStatus(403);
});

router.post('/webhook', async (req, res, next) => {
  const appSecret = process.env.META_WHATSAPP_APP_SECRET;
  if (!appSecret) return res.status(503).json({ error: 'WhatsApp webhook signature verification is not configured' });
  if (!verifyWhatsAppSignature(req.rawBody, req.get('x-hub-signature-256'), appSecret)) {
    return res.status(401).json({ error: 'Invalid webhook signature' });
  }
  const messages = (req.body?.entry || [])
    .flatMap(entry => entry.changes || [])
    .flatMap(change => change.value?.messages || [])
    .filter(message => message.type === 'text' && typeof message.text?.body === 'string');

  try {
    for (const message of messages) {
      await handleWhatsAppReply({
        phone: message.from,
        text: message.text.body,
        messageId: message.id
      });
    }
    return res.sendStatus(200);
  } catch (error) {
    return next(error);
  }
});

export default router;
