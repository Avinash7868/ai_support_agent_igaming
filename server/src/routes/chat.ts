/**
 * Player-facing chat API (consumed by the chat widget).
 * Draft mode: the agent's reply is stored with isDraft=true and is NOT visible to the
 * player until staff approves it. The RG classifier runs on every player message
 * BEFORE the agent; medium/high risk creates a compliance flag in code — guaranteed,
 * not dependent on model behaviour.
 */
import { Router } from 'express';
import { Conversation, ChatMessage, Player } from '../models.js';
import * as svc from '../services/backoffice-service.js';
import { classifyRg } from '../agent/rg-classifier.js';
import { runAgent } from '../agent/agent.js';

export const chat = Router();

// POST /api/chat/conversations  { playerExternalId }
chat.post('/conversations', async (req, res) => {
  const player = await svc.findPlayer(String(req.body?.playerExternalId ?? ''));
  if (!player) return res.status(404).json({ error: 'player_not_found' });
  const conversation = await Conversation.create({ playerId: player.id, status: 'open' });
  res.status(201).json(conversation);
});

// GET /api/chat/conversations/:id — player view: drafts are hidden
chat.get('/conversations/:id', async (req, res) => {
  const conversation = await Conversation.findByPk(Number(req.params.id));
  if (!conversation) return res.status(404).json({ error: 'conversation_not_found' });
  // System messages are internal notes for staff (escalation reasons, RG context);
  // the player sees only the conversation itself.
  const messages = await ChatMessage.findAll({
    where: { conversationId: conversation.id, isDraft: false, role: ['player', 'assistant', 'staff'] },
    order: [['createdAt', 'ASC'], ['id', 'ASC']],
  });
  res.json({ conversation, messages });
});

// POST /api/chat/conversations/:id/messages  { content }
chat.post('/conversations/:id/messages', async (req, res) => {
  const content = String(req.body?.content ?? '').trim();
  if (!content) return res.status(400).json({ error: 'empty_message' });
  if (content.length > 4000) return res.status(400).json({ error: 'message_too_long' });

  const conversation = await Conversation.findByPk(Number(req.params.id));
  if (!conversation) return res.status(404).json({ error: 'conversation_not_found' });
  const player = await Player.findByPk(conversation.playerId);
  if (!player) return res.status(404).json({ error: 'player_not_found' });

  const playerMessage = await ChatMessage.create({
    conversationId: conversation.id, role: 'player', content, isDraft: false,
  });

  // 1. RG screen — every message, before the agent sees it.
  const rg = await classifyRg(content);
  if (rg.risk === 'medium' || rg.risk === 'high') {
    // Code-level guarantee: the flag exists whatever the model does next.
    await svc.createRgFlag({
      playerId: player.id, conversationId: conversation.id,
      reason: rg.reason, severity: rg.risk,
    });
  }

  // 2. Agent drafts a grounded reply.
  try {
    const history = await ChatMessage.findAll({
      where: { conversationId: conversation.id },
      order: [['createdAt', 'ASC'], ['id', 'ASC']],
    });
    const result = await runAgent({ player, conversation, history, rg });
    const draft = await ChatMessage.create({
      conversationId: conversation.id, role: 'assistant', content: result.reply, isDraft: true,
    });
    res.status(201).json({
      playerMessage, draft,
      rg: { risk: rg.risk },
      toolCalls: result.toolCalls.map((t) => t.name),
      agentMode: result.mode,
    });
  } catch (err) {
    console.error('Agent error:', err);
    await svc.escalateConversation(conversation.id, 'Agent failed to draft a reply');
    res.status(502).json({ error: 'agent_failed', playerMessage });
  }
});
