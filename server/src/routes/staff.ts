/**
 * Staff-facing API (consumed by the dashboard): conversation queues, draft
 * approval (the draft-mode mechanic), RG flag review, and headline metrics.
 */
import { Router } from 'express';
import { Conversation, ChatMessage, Player, RgFlag } from '../models.js';

export const staff = Router();

// GET /api/staff/conversations — queue view
staff.get('/conversations', async (_req, res) => {
  const conversations = await Conversation.findAll({
    include: [Player],
    order: [['updatedAt', 'DESC']],
  });
  const result = [];
  for (const c of conversations) {
    const last = await ChatMessage.findOne({
      where: { conversationId: c.id },
      order: [['createdAt', 'DESC'], ['id', 'DESC']],
    });
    const pendingDrafts = await ChatMessage.count({ where: { conversationId: c.id, isDraft: true } });
    result.push({
      id: c.id, status: c.status, rgFlagged: c.rgFlagged,
      player: (c as unknown as { player?: Player }).player ?? null,
      lastMessage: last ? { role: last.role, content: last.content.slice(0, 120), at: last.createdAt } : null,
      pendingDrafts,
      updatedAt: c.updatedAt,
    });
  }
  res.json(result);
});

// GET /api/staff/conversations/:id — full transcript including drafts
staff.get('/conversations/:id', async (req, res) => {
  const conversation = await Conversation.findByPk(Number(req.params.id), { include: [Player] });
  if (!conversation) return res.status(404).json({ error: 'conversation_not_found' });
  const messages = await ChatMessage.findAll({
    where: { conversationId: conversation.id },
    order: [['createdAt', 'ASC'], ['id', 'ASC']],
  });
  res.json({ conversation, messages });
});

// POST /api/staff/messages/:id/approve  { content? } — approve (optionally edit) a draft
staff.post('/messages/:id/approve', async (req, res) => {
  const message = await ChatMessage.findByPk(Number(req.params.id));
  if (!message) return res.status(404).json({ error: 'message_not_found' });
  if (!message.isDraft) return res.status(409).json({ error: 'not_a_draft' });
  const edited = typeof req.body?.content === 'string' && req.body.content.trim()
    ? req.body.content.trim() : null;
  if (edited) message.content = edited;
  message.isDraft = false;
  await message.save();
  res.json(message);
});

// POST /api/staff/messages/:id/reject — discard a draft
staff.post('/messages/:id/reject', async (req, res) => {
  const message = await ChatMessage.findByPk(Number(req.params.id));
  if (!message) return res.status(404).json({ error: 'message_not_found' });
  if (!message.isDraft) return res.status(409).json({ error: 'not_a_draft' });
  await message.destroy();
  res.json({ ok: true });
});

// POST /api/staff/rg-flags/:id/review
staff.post('/rg-flags/:id/review', async (req, res) => {
  const flag = await RgFlag.findByPk(Number(req.params.id));
  if (!flag) return res.status(404).json({ error: 'flag_not_found' });
  flag.status = 'reviewed';
  await flag.save();
  res.json(flag);
});

// GET /api/staff/metrics — headline numbers for the dashboard
staff.get('/metrics', async (_req, res) => {
  res.json({
    openConversations: await Conversation.count({ where: { status: 'open' } }),
    escalatedConversations: await Conversation.count({ where: { status: 'escalated' } }),
    pendingDrafts: await ChatMessage.count({ where: { isDraft: true } }),
    openRgFlags: await RgFlag.count({ where: { status: 'open' } }),
    totalMessages: await ChatMessage.count(),
  });
});
