/**
 * Service layer over the synthetic back office.
 * Used by BOTH the REST routes and the agent's tools — one source of truth.
 * In a real deployment this module is reimplemented against the operator's platform API.
 */
import { Op } from 'sequelize';
import {
  Player, Withdrawal, KycDocument, Bonus, PlayerBonus, ActivityEvent,
  Conversation, ChatMessage, RgFlag,
} from '../models.js';

export async function findPlayer(idOrExternal: string | number): Promise<Player | null> {
  const s = String(idOrExternal);
  if (/^\d+$/.test(s)) return Player.findByPk(Number(s));
  return Player.findOne({ where: { externalId: s } });
}

export async function searchPlayers(search: string): Promise<Player[]> {
  const where = search
    ? {
        [Op.or]: [
          { name: { [Op.like]: `%${search}%` } },
          { email: { [Op.like]: `%${search}%` } },
          { externalId: { [Op.like]: `%${search}%` } },
        ],
      }
    : undefined;
  return Player.findAll({ where, limit: 25, order: [['externalId', 'ASC']] });
}

export async function getWithdrawals(playerId: number): Promise<Withdrawal[]> {
  return Withdrawal.findAll({ where: { playerId }, order: [['requestedAt', 'DESC']] });
}

export async function getKyc(playerId: number) {
  const documents = await KycDocument.findAll({ where: { playerId } });
  const verified = documents.length > 0 && documents.every((d) => d.status === 'approved');
  return { verified, documents };
}

export async function getBonuses(playerId: number): Promise<PlayerBonus[]> {
  return PlayerBonus.findAll({
    where: { playerId },
    include: [Bonus],
    order: [['grantedAt', 'DESC']],
  });
}

export async function getActivity(playerId: number, days = 14): Promise<ActivityEvent[]> {
  const clamped = Math.min(days || 14, 90);
  const since = new Date(Date.now() - clamped * 24 * 3600 * 1000);
  return ActivityEvent.findAll({
    where: { playerId, at: { [Op.gte]: since } },
    order: [['at', 'DESC']],
  });
}

export async function createRgFlag(opts: {
  playerId: number;
  conversationId?: number | null;
  reason: string;
  severity: 'low' | 'medium' | 'high';
}): Promise<RgFlag> {
  if (opts.conversationId) {
    await Conversation.update({ rgFlagged: true }, { where: { id: opts.conversationId } });
    // One open flag per conversation: the risk screen and the agent's tool call
    // both report the same concern, so merge instead of duplicating.
    const open = await RgFlag.findOne({ where: { conversationId: opts.conversationId, status: 'open' } });
    if (open) {
      if (SEVERITY_RANK[opts.severity] > SEVERITY_RANK[open.severity]) {
        await open.update({ severity: opts.severity, reason: opts.reason });
      }
      return open;
    }
  }
  return RgFlag.create({ ...opts, status: 'open' });
}

const SEVERITY_RANK = { low: 0, medium: 1, high: 2 } as const;

export async function escalateConversation(conversationId: number, note: string): Promise<void> {
  await Conversation.update({ status: 'escalated' }, { where: { id: conversationId } });
  await ChatMessage.create({
    conversationId,
    role: 'system',
    content: `Escalated to human support: ${note}`,
    isDraft: false,
  });
}

export async function listRgFlags(): Promise<RgFlag[]> {
  return RgFlag.findAll({ include: [Player], order: [['createdAt', 'DESC']] });
}
