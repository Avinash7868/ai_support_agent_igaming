/**
 * The agent core.
 * Live mode: Claude Opus 5.5 with tool use in a manual loop — every account fact in the
 *   reply must come from a tool result (enforced by the system prompt; the tools are
 *   player-scoped so cross-player access is impossible by construction).
 *   Server-side refusal fallbacks are enabled; a refusal that survives the chain
 *   escalates to a human instead of leaving the player unanswered.
 * Mock mode (AGENT_MODE=mock, or no API key): deterministic keyword→tool→template
 *   pipeline that executes the SAME tools against the SAME database — used by tests
 *   and E2E so the full data flow is exercised with zero API spend.
 */
import Anthropic from '@anthropic-ai/sdk';
import type { Conversation, Player, ChatMessage } from '../models.js';
import { buildSystemPrompt, rgContextNote } from './prompts.js';
import { toolDefinitions, executeTool, type ToolSideEffects } from './tools.js';
import { agentMode, type RgResult } from './rg-classifier.js';

export interface AgentResult {
  reply: string;
  toolCalls: { name: string; input: Record<string, unknown> }[];
  effects: ToolSideEffects;
  mode: 'live' | 'mock';
}

const MAX_LOOP_ITERATIONS = 6;

let client: Anthropic | null = null;
function getClient(): Anthropic {
  if (!client) client = new Anthropic();
  return client;
}

function historyToMessages(history: ChatMessage[]): Anthropic.MessageParam[] {
  const messages: Anthropic.MessageParam[] = [];
  for (const m of history) {
    if (m.role === 'player') messages.push({ role: 'user', content: m.content });
    else if (m.role === 'assistant') messages.push({ role: 'assistant', content: m.content });
    // 'system' (internal notes) and 'staff' messages are not part of the model conversation for now
  }
  return messages;
}

export async function runAgent(opts: {
  player: Player;
  conversation: Conversation;
  history: ChatMessage[];
  rg: RgResult;
}): Promise<AgentResult> {
  const mode = agentMode();
  if (mode === 'mock') return runMockAgent(opts);
  return runLiveAgent(opts);
}

// ---------------------------------------------------------------- live

async function runLiveAgent(opts: {
  player: Player;
  conversation: Conversation;
  history: ChatMessage[];
  rg: RgResult;
}): Promise<AgentResult> {
  const { player, conversation, rg } = opts;
  const effects: ToolSideEffects = {};
  const toolCalls: AgentResult['toolCalls'] = [];
  const ctx = { player, conversation };

  const messages: Anthropic.MessageParam[] = historyToMessages(opts.history);
  if (rg.risk === 'medium' || rg.risk === 'high') {
    // Operator channel: mid-conversation system message (supported on Claude Opus 5.5),
    // appended after the latest user message — prompt-injection-safe.
    messages.push({ role: 'system', content: rgContextNote(rg.risk, rg.reason) } as unknown as Anthropic.MessageParam);
  }

  for (let i = 0; i < MAX_LOOP_ITERATIONS; i++) {
    const response = await getClient().beta.messages.create({
      model: process.env.AGENT_MODEL ?? 'claude-opus-5-5',
      max_tokens: 4096,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      system: buildSystemPrompt(player),
      messages: messages as Anthropic.Beta.BetaMessageParam[],
      tools: toolDefinitions as unknown as Anthropic.Beta.BetaTool[],
    });

    if (response.stop_reason === 'refusal') {
      // The whole fallback chain declined — never leave the player unanswered.
      await executeTool('escalate_to_human', { reason: 'Model declined to answer; needs human review' }, ctx, effects);
      return {
        reply: 'I want to make sure you get the right help with this, so I’m passing you to one of my colleagues. They’ll be with you shortly.',
        toolCalls, effects, mode: 'live',
      };
    }

    const toolUses = response.content.filter(
      (b): b is Anthropic.Beta.BetaToolUseBlock => b.type === 'tool_use',
    );

    if (response.stop_reason === 'tool_use' && toolUses.length > 0) {
      messages.push({ role: 'assistant', content: response.content } as unknown as Anthropic.MessageParam);
      // Execute ALL tool calls, return ALL results in a SINGLE user message.
      const results: Anthropic.ToolResultBlockParam[] = [];
      for (const tu of toolUses) {
        const input = (tu.input ?? {}) as Record<string, unknown>;
        toolCalls.push({ name: tu.name, input });
        let content: string;
        try {
          content = await executeTool(tu.name, input, ctx, effects);
        } catch (err) {
          content = JSON.stringify({ error: 'tool_execution_failed', detail: String(err) });
        }
        results.push({ type: 'tool_result', tool_use_id: tu.id, content });
      }
      messages.push({ role: 'user', content: results });
      continue;
    }

    const reply = response.content
      .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === 'text')
      .map((b) => b.text).join('\n').trim();

    if (!reply) break;
    return { reply, toolCalls, effects, mode: 'live' };
  }

  // Loop exhausted or empty reply — fail safe to a human.
  await executeTool('escalate_to_human', { reason: 'Agent could not produce a grounded reply' }, ctx, effects);
  return {
    reply: 'Let me get a colleague to look into this properly for you — one moment please.',
    toolCalls, effects, mode: 'live',
  };
}

// ---------------------------------------------------------------- mock

async function runMockAgent(opts: {
  player: Player;
  conversation: Conversation;
  history: ChatMessage[];
  rg: RgResult;
}): Promise<AgentResult> {
  const { player, conversation, rg } = opts;
  const effects: ToolSideEffects = {};
  const toolCalls: AgentResult['toolCalls'] = [];
  const ctx = { player, conversation };
  const lastPlayerMessage = [...opts.history].reverse().find((m) => m.role === 'player')?.content ?? '';
  const text = lastPlayerMessage.toLowerCase();
  const first = player.name.split(' ')[0];

  const call = async (name: string, input: Record<string, unknown> = {}) => {
    toolCalls.push({ name, input });
    return JSON.parse(await executeTool(name, input, ctx, effects));
  };

  // RG path wins over everything (golden rule 3).
  if (rg.risk === 'medium' || rg.risk === 'high') {
    await call('flag_responsible_gambling', { reason: rg.reason, severity: rg.risk });
    await call('escalate_to_human', { reason: 'Responsible gambling concern — specialist follow-up' });
    return {
      reply: `I hear you, ${first} — and I'm genuinely sorry things feel this way right now. I'm not going to suggest playing more. In your account settings you can set a deposit limit, take a time-out, or self-exclude, and any of those takes effect immediately. I'm also connecting you with a colleague who can help properly. You don't have to sort this out alone.`,
      toolCalls, effects, mode: 'mock',
    };
  }

  // Bonus questions are checked BEFORE withdrawals: "why can't I withdraw my bonus
  // winnings?" is a wagering question, not a payout-status question.
  // Keywords cover the demo markets: English, Dutch, German, Swedish.
  if (/bonus|wager|free spin|promotion|inzetvereiste|umsatz|omsättningskrav/.test(text)) {
    const bonuses = await call('get_bonus_status');
    const active = Array.isArray(bonuses) ? bonuses.find((b: { status: string }) => b.status === 'active') : null;
    if (!active) {
      return { reply: `You don't have an active bonus right now, ${first}.`, toolCalls, effects, mode: 'mock' };
    }
    return {
      reply: `Your ${active.name} (€${active.bonusAmount}) has a ${active.wageringMultiplier}x wagering requirement: you've wagered €${active.wageringCompleted} of €${active.wageringRequired}, so €${active.wageringRemaining} to go before winnings become withdrawable. Terms: ${active.gameRestrictions}; expires ${String(active.expiresAt).slice(0, 10)}.`,
      toolCalls, effects, mode: 'mock',
    };
  }

  if (/withdraw|payout|cash\s*out|my money|opname|uitbetal|auszahlung|uttag|utbetalning/.test(text)) {
    const withdrawals = await call('get_withdrawal_status');
    const w = Array.isArray(withdrawals) ? withdrawals[0] : null;
    if (!w) {
      return { reply: `I checked your account, ${first}, and I don't see any withdrawal requests yet. If you just submitted one, give it a minute and ask me again.`, toolCalls, effects, mode: 'mock' };
    }
    if (w.status === 'awaiting_kyc') {
      const kyc = await call('get_kyc_status');
      const rejected = kyc.documents?.find((d: { status: string }) => d.status === 'rejected');
      const fix = rejected ? ` Our team reviewed your ${String(rejected.type).replace('_', ' ')} and couldn't accept it: ${rejected.rejectionReason}` : '';
      return {
        reply: `Your withdrawal of €${w.amount} is on hold waiting for account verification, ${first}.${fix} As soon as the new document is approved, the payout continues automatically.`,
        toolCalls, effects, mode: 'mock',
      };
    }
    const eta = w.etaHours ? ` It should reach you within ${w.etaHours} hours.` : '';
    return {
      reply: `Your withdrawal of €${w.amount} via ${String(w.method).replace('_', ' ')} is currently "${String(w.status).replace(/_/g, ' ')}" — ${w.statusReason ?? 'no issues found'}.${eta}`,
      toolCalls, effects, mode: 'mock',
    };
  }

  if (/verif|kyc|document|dokument|identity|identiteit|ausweis|id proof|adres/.test(text)) {
    const kyc = await call('get_kyc_status');
    if (kyc.verified) {
      return { reply: `Good news, ${first} — your account is fully verified. Nothing more needed from you.`, toolCalls, effects, mode: 'mock' };
    }
    const rejected = kyc.documents?.find((d: { status: string }) => d.status === 'rejected');
    const missing = kyc.documents?.filter((d: { status: string }) => d.status === 'missing' || d.status === 'under_review');
    const parts = [];
    if (rejected) parts.push(`your ${String(rejected.type).replace('_', ' ')} was rejected: ${rejected.rejectionReason}`);
    if (missing?.length) parts.push(`still pending: ${missing.map((d: { type: string }) => String(d.type).replace('_', ' ')).join(', ')}`);
    return {
      reply: `Your account isn't fully verified yet, ${first} — ${parts.join('; ') || 'our team is still reviewing your documents'}.`,
      toolCalls, effects, mode: 'mock',
    };
  }

  if (/human|real person|agent|somebody|someone|medewerker|mitarbeiter|mensch|människa/.test(text)) {
    await call('escalate_to_human', { reason: 'Player asked for a human' });
    return { reply: `Of course, ${first} — I'm connecting you with a colleague now. They'll have the full context of this chat.`, toolCalls, effects, mode: 'mock' };
  }

  return {
    reply: `Happy to help, ${first}! I can check your withdrawals, account verification, or bonus status — what would you like to know?`,
    toolCalls, effects, mode: 'mock',
  };
}
