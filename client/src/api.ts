/** Typed fetch helpers for the server API (proxied under /api). */

export interface PlayerSummary {
  id: number;
  externalId: string;
  name: string;
  country: string;
  language: string;
  vipLevel: string;
}

export interface Message {
  id: number;
  conversationId: number;
  role: 'player' | 'assistant' | 'staff' | 'system';
  content: string;
  isDraft: boolean;
  createdAt: string;
}

export interface ConversationInfo {
  id: number;
  status: 'open' | 'pending_staff' | 'escalated' | 'closed';
  rgFlagged: boolean;
  playerId: number;
}

export interface QueueRow {
  id: number;
  status: ConversationInfo['status'];
  rgFlagged: boolean;
  player: PlayerSummary | null;
  lastMessage: { role: string; content: string; at: string } | null;
  pendingDrafts: number;
  updatedAt: string;
}

export interface RgFlagRow {
  id: number;
  reason: string;
  severity: 'low' | 'medium' | 'high';
  status: 'open' | 'reviewed';
  createdAt: string;
  player?: PlayerSummary;
  conversationId: number | null;
}

export interface Metrics {
  openConversations: number;
  escalatedConversations: number;
  pendingDrafts: number;
  openRgFlags: number;
  totalMessages: number;
}

async function json<T>(res: Response): Promise<T> {
  if (!res.ok) throw new Error(`${res.status} ${await res.text()}`);
  return res.json() as Promise<T>;
}

export const api = {
  startConversation: (playerExternalId: string) =>
    fetch('/api/chat/conversations', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ playerExternalId }),
    }).then((r) => json<ConversationInfo>(r)),

  playerView: (conversationId: number) =>
    fetch(`/api/chat/conversations/${conversationId}`).then((r) =>
      json<{ conversation: ConversationInfo; messages: Message[] }>(r)),

  sendMessage: (conversationId: number, content: string) =>
    fetch(`/api/chat/conversations/${conversationId}/messages`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ content }),
    }).then((r) => json<{ playerMessage: Message; draft: Message; rg: { risk: string }; toolCalls: string[] }>(r)),

  staffQueue: () => fetch('/api/staff/conversations').then((r) => json<QueueRow[]>(r)),

  staffConversation: (id: number) =>
    fetch(`/api/staff/conversations/${id}`).then((r) =>
      json<{ conversation: ConversationInfo & { player?: PlayerSummary }; messages: Message[] }>(r)),

  approveDraft: (messageId: number, content?: string) =>
    fetch(`/api/staff/messages/${messageId}/approve`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(content ? { content } : {}),
    }).then((r) => json<Message>(r)),

  rejectDraft: (messageId: number) =>
    fetch(`/api/staff/messages/${messageId}/reject`, { method: 'POST' }).then((r) => json<{ ok: boolean }>(r)),

  rgFlags: () => fetch('/api/backoffice/rg-flags').then((r) => json<RgFlagRow[]>(r)),

  reviewRgFlag: (id: number) =>
    fetch(`/api/staff/rg-flags/${id}/review`, { method: 'POST' }).then((r) => json<RgFlagRow>(r)),

  metrics: () => fetch('/api/staff/metrics').then((r) => json<Metrics>(r)),
};
