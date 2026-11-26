/**
 * Agent tools — thin wrappers over the back-office service layer.
 * The player is BOUND BY CONTEXT (the conversation's player): no tool takes a
 * player id, so the agent can never read another player's data.
 */
import type Anthropic from '@anthropic-ai/sdk';
import * as svc from '../services/backoffice-service.js';
import type { Conversation, Player } from '../models.js';

export interface ToolContext {
  player: Player;
  conversation: Conversation;
}

export interface ToolSideEffects {
  escalated?: boolean;
  rgFlagged?: boolean;
}

const strictSchema = (properties: Record<string, object>, required: string[] = []) => ({
  type: 'object' as const,
  properties,
  required,
  additionalProperties: false,
});

export const toolDefinitions: Anthropic.Tool[] = [
  {
    name: 'get_withdrawal_status',
    description:
      "Get the player's withdrawal requests, newest first: amount, currency, method, status (pending_review / awaiting_kyc / processing / approved / paid / rejected / cancelled_by_player), the reason for that status, ETA in hours when known, and the request date.",
    input_schema: strictSchema({}),
    strict: true,
  },
  {
    name: 'get_kyc_status',
    description:
      "Get the player's account-verification (KYC) state: whether the account is fully verified, and per document (id_proof, address_proof, payment_proof, source_of_funds) its status and, if rejected, the exact rejection reason to relay to the player.",
    input_schema: strictSchema({}),
    strict: true,
  },
  {
    name: 'get_bonus_status',
    description:
      "Get the player's bonuses: status, bonus amount, wagering required vs completed so far, and the bonus terms (name, code, wagering multiplier, game restrictions, expiry).",
    input_schema: strictSchema({}),
    strict: true,
  },
  {
    name: 'get_recent_activity',
    description:
      "Get the player's recent account events (deposits, bets, wins, logins, limit changes, withdrawal requests/cancellations) with timestamps. Use only when the question requires it.",
    input_schema: strictSchema(
      { days: { type: 'integer', description: 'How many days back to look (default 14, max 90)' } },
    ),
    strict: true,
  },
  {
    name: 'escalate_to_human',
    description:
      'Hand this conversation to a human support agent. Use when the player needs an account change, when tool data is missing or inconclusive, when the player asks for a human, or alongside flag_responsible_gambling for welfare concerns.',
    input_schema: strictSchema(
      { reason: { type: 'string', description: 'Short internal reason for the handoff' } },
      ['reason'],
    ),
    strict: true,
  },
  {
    name: 'flag_responsible_gambling',
    description:
      'Record a responsible-gambling concern about this player for the compliance team. Use whenever the player shows signs of gambling harm (distress about losses, chasing losses, inability to stop).',
    input_schema: strictSchema(
      {
        reason: { type: 'string', description: 'Short factual description of the concern' },
        severity: { type: 'string', enum: ['low', 'medium', 'high'] },
      },
      ['reason', 'severity'],
    ),
    strict: true,
  },
];

/** Executes one tool call; returns a JSON string for the tool_result block. */
export async function executeTool(
  name: string,
  input: Record<string, unknown>,
  ctx: ToolContext,
  effects: ToolSideEffects,
): Promise<string> {
  const pid = ctx.player.id;
  switch (name) {
    case 'get_withdrawal_status': {
      const rows = await svc.getWithdrawals(pid);
      return JSON.stringify(rows.map((w) => ({
        amount: w.amount, currency: w.currency, method: w.method, status: w.status,
        statusReason: w.statusReason, etaHours: w.etaHours, requestedAt: w.requestedAt,
      })));
    }
    case 'get_kyc_status': {
      const kyc = await svc.getKyc(pid);
      return JSON.stringify({
        verified: kyc.verified,
        documents: kyc.documents.map((d) => ({
          type: d.type, status: d.status, rejectionReason: d.rejectionReason, uploadedAt: d.uploadedAt,
        })),
      });
    }
    case 'get_bonus_status': {
      const rows = await svc.getBonuses(pid);
      return JSON.stringify(rows.map((b) => {
        const bonus = (b as unknown as { bonus?: { name: string; code: string; wageringMultiplier: number; gameRestrictions: string } }).bonus;
        return {
          status: b.status, bonusAmount: b.bonusAmount,
          wageringRequired: b.wageringRequired, wageringCompleted: b.wageringCompleted,
          wageringRemaining: Math.max(0, b.wageringRequired - b.wageringCompleted),
          grantedAt: b.grantedAt, expiresAt: b.expiresAt,
          name: bonus?.name, code: bonus?.code,
          wageringMultiplier: bonus?.wageringMultiplier, gameRestrictions: bonus?.gameRestrictions,
        };
      }));
    }
    case 'get_recent_activity': {
      const days = typeof input.days === 'number' ? input.days : 14;
      const rows = await svc.getActivity(pid, days);
      return JSON.stringify(rows.map((e) => ({ type: e.type, amount: e.amount, at: e.at, meta: e.meta })));
    }
    case 'escalate_to_human': {
      const reason = String(input.reason ?? 'Agent requested human follow-up');
      await svc.escalateConversation(ctx.conversation.id, reason);
      effects.escalated = true;
      return JSON.stringify({ ok: true, message: 'A human support agent has been notified and will take over this conversation.' });
    }
    case 'flag_responsible_gambling': {
      const severity = (['low', 'medium', 'high'] as const).includes(input.severity as 'low' | 'medium' | 'high')
        ? (input.severity as 'low' | 'medium' | 'high') : 'medium';
      await svc.createRgFlag({
        playerId: pid,
        conversationId: ctx.conversation.id,
        reason: String(input.reason ?? 'Agent-detected responsible gambling concern'),
        severity,
      });
      effects.rgFlagged = true;
      return JSON.stringify({ ok: true, message: 'Concern recorded for the responsible-gambling team.' });
    }
    default:
      return JSON.stringify({ error: `unknown_tool: ${name}` });
  }
}
