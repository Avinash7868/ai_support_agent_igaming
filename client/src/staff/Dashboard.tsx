import { useCallback, useEffect, useState } from 'react';
import { api, type Metrics, type Message, type QueueRow, type RgFlagRow } from '../api';
import { renderContent } from '../text';

/** Severity chips: semantic color always paired with the text label. */
const SEVERITY: Record<string, string> = {
  low: 'bg-bone text-dim border-line',
  medium: 'bg-draft-bg text-draft border-draft/40',
  high: 'bg-risk-bg text-risk border-risk/40',
};

function statusLabel(s: string) {
  return s.replace(/_/g, ' ');
}

function StatTile({
  label,
  value,
  tone,
  testid,
}: {
  label: string;
  value: number;
  tone?: 'draft' | 'risk';
  testid: string;
}) {
  const toneClass =
    value > 0 && tone === 'draft' ? 'text-draft' : value > 0 && tone === 'risk' ? 'text-risk' : 'text-char';
  return (
    <div className="px-4 py-4">
      <p className={`text-3xl font-bold tabular-nums leading-none ${toneClass}`} data-testid={testid}>
        {value}
      </p>
      <p className="text-xs text-dim mt-1.5">{label}</p>
    </div>
  );
}

const chip = 'inline-flex items-center text-xs font-semibold px-2 py-0.5 rounded-full border';

export default function Dashboard() {
  const [metrics, setMetrics] = useState<Metrics | null>(null);
  const [queue, setQueue] = useState<QueueRow[]>([]);
  const [flags, setFlags] = useState<RgFlagRow[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [transcript, setTranscript] = useState<Message[]>([]);
  const [convInfo, setConvInfo] = useState<{ status: string; rgFlagged: boolean; playerName?: string } | null>(null);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editText, setEditText] = useState('');

  const refresh = useCallback(async () => {
    try {
      const [m, q, f] = await Promise.all([api.metrics(), api.staffQueue(), api.rgFlags()]);
      setMetrics(m);
      setQueue(q);
      setFlags(f);
    } catch { /* transient */ }
  }, []);

  const loadTranscript = useCallback(async (id: number) => {
    try {
      const view = await api.staffConversation(id);
      setTranscript(view.messages);
      setConvInfo({
        status: view.conversation.status,
        rgFlagged: view.conversation.rgFlagged,
        playerName: view.conversation.player?.name,
      });
    } catch { /* transient */ }
  }, []);

  useEffect(() => {
    refresh();
    const t = setInterval(refresh, 3000);
    return () => clearInterval(t);
  }, [refresh]);

  useEffect(() => {
    if (selectedId == null) return;
    loadTranscript(selectedId);
    const t = setInterval(() => loadTranscript(selectedId), 3000);
    return () => clearInterval(t);
  }, [selectedId, loadTranscript]);

  async function approve(messageId: number, content?: string) {
    await api.approveDraft(messageId, content);
    setEditingId(null);
    if (selectedId != null) await loadTranscript(selectedId);
    await refresh();
  }

  async function reject(messageId: number) {
    await api.rejectDraft(messageId);
    if (selectedId != null) await loadTranscript(selectedId);
    await refresh();
  }

  async function reviewFlag(id: number) {
    await api.reviewRgFlag(id);
    await refresh();
  }

  return (
    <div className="w-full max-w-7xl mx-auto p-4 sm:p-6 space-y-5">
      {/* Metrics band: one surface, hairline-divided — not five floating cards. */}
      <section
        className="bg-paper border border-line rounded-lg grid grid-cols-2 sm:grid-cols-5 divide-x divide-y sm:divide-y-0 divide-line overflow-hidden"
        aria-label="Live metrics"
      >
        <StatTile label="Open conversations" value={metrics?.openConversations ?? 0} testid="stat-open" />
        <StatTile label="Escalated" value={metrics?.escalatedConversations ?? 0} testid="stat-escalated" />
        <StatTile label="Drafts awaiting approval" value={metrics?.pendingDrafts ?? 0} tone="draft" testid="stat-drafts" />
        <StatTile label="Open RG flags" value={metrics?.openRgFlags ?? 0} tone="risk" testid="stat-rg" />
        <StatTile label="Total messages" value={metrics?.totalMessages ?? 0} testid="stat-messages" />
      </section>

      {/* Workbench: queue | transcript | responsible gambling, on one surface. */}
      <div className="bg-paper border border-line rounded-lg grid lg:grid-cols-[300px_minmax(0,1fr)_320px] lg:divide-x divide-line overflow-hidden lg:min-h-[62vh]">
        {/* Queue */}
        <section className="min-w-0 border-b lg:border-b-0 border-line">
          <h2 className="px-4 py-3 border-b border-line font-bold text-sm">Conversations</h2>
          <div className="divide-y divide-line/60 max-h-[65vh] overflow-y-auto" data-testid="conversation-queue">
            {queue.length === 0 && (
              <p className="p-4 text-sm text-dim">
                No conversations yet. Send a message from the player view to see one arrive here.
              </p>
            )}
            {queue.map((c) => (
              <button
                key={c.id}
                onClick={() => setSelectedId(c.id)}
                data-testid={`queue-row-${c.id}`}
                className={`w-full text-left px-4 py-3 border-l-2 transition-colors ${
                  selectedId === c.id ? 'border-l-pine bg-bone' : 'border-l-transparent hover:bg-bone/60'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-sm truncate">{c.player?.name ?? 'Unknown player'}</span>
                  <span className="flex gap-1 shrink-0">
                    {c.pendingDrafts > 0 && (
                      <span className={`${chip} bg-draft-bg text-draft border-draft/40`}>
                        {c.pendingDrafts} draft{c.pendingDrafts > 1 ? 's' : ''}
                      </span>
                    )}
                    {c.rgFlagged && (
                      <span className={`${chip} bg-risk-bg text-risk border-risk/40`}>RG</span>
                    )}
                  </span>
                </div>
                <p className="text-xs text-dim truncate mt-0.5">
                  {c.lastMessage ? `${c.lastMessage.role}: ${c.lastMessage.content}` : 'No messages yet'}
                </p>
                <p className="text-xs text-dim/70 mt-0.5">{statusLabel(c.status)}</p>
              </button>
            ))}
          </div>
        </section>

        {/* Transcript + draft approval */}
        <section className="min-w-0 flex flex-col max-h-[70vh] border-b lg:border-b-0 border-line">
          <div className="px-4 py-3 border-b border-line flex items-center justify-between gap-2">
            <h2 className="font-bold text-sm truncate">
              {convInfo?.playerName ? `Transcript — ${convInfo.playerName}` : 'Transcript'}
            </h2>
            {convInfo && (
              <span className="flex gap-1.5 shrink-0">
                <span className={`${chip} bg-bone text-dim border-line`} data-testid="conv-status">
                  {statusLabel(convInfo.status)}
                </span>
                {convInfo.rgFlagged && (
                  <span className={`${chip} bg-risk-bg text-risk border-risk/40`} data-testid="conv-rg-badge">
                    RG flagged
                  </span>
                )}
              </span>
            )}
          </div>
          <div className="flex-1 overflow-y-auto p-4 space-y-3" data-testid="staff-transcript">
            {selectedId == null && (
              <p className="text-sm text-dim text-center mt-10">
                Select a conversation to read it and approve drafts.
              </p>
            )}
            {transcript.map((m) => (
              <div key={m.id}>
                {m.role === 'system' ? (
                  <p className="text-xs text-dim italic text-center">{m.content}</p>
                ) : m.isDraft ? (
                  /* The money moment: the one bold element on this surface. */
                  <div
                    className="rounded-md border border-draft/40 border-l-4 border-l-brass bg-draft-bg p-3.5"
                    data-testid={`draft-${m.id}`}
                  >
                    <p className="text-xs font-bold text-draft mb-1.5">AI draft — waiting for your approval</p>
                    {editingId === m.id ? (
                      <>
                        <textarea
                          value={editText}
                          onChange={(e) => setEditText(e.target.value)}
                          rows={4}
                          className="w-full text-sm p-2.5 rounded-md border border-line bg-paper"
                        />
                        <div className="flex gap-2 mt-2">
                          <button
                            onClick={() => approve(m.id, editText)}
                            className="px-3.5 py-1.5 rounded-md bg-pine text-paper text-xs font-bold hover:bg-pine-deep transition-colors"
                          >
                            Approve edit
                          </button>
                          <button
                            onClick={() => setEditingId(null)}
                            className="px-3.5 py-1.5 rounded-md border border-line text-xs font-semibold hover:bg-bone transition-colors"
                          >
                            Cancel
                          </button>
                        </div>
                      </>
                    ) : (
                      <>
                        <p className="text-sm whitespace-pre-wrap">{renderContent(m.content)}</p>
                        <div className="flex gap-2 mt-2.5">
                          <button
                            onClick={() => approve(m.id)}
                            data-testid={`approve-${m.id}`}
                            className="px-3.5 py-1.5 rounded-md bg-pine text-paper text-xs font-bold hover:bg-pine-deep transition-colors"
                          >
                            Approve &amp; send
                          </button>
                          <button
                            onClick={() => { setEditingId(m.id); setEditText(m.content); }}
                            className="px-3.5 py-1.5 rounded-md border border-line text-xs font-semibold hover:bg-bone transition-colors"
                          >
                            Edit
                          </button>
                          <button
                            onClick={() => reject(m.id)}
                            className="px-3.5 py-1.5 rounded-md border border-risk/30 text-risk text-xs font-semibold hover:bg-risk-bg transition-colors"
                          >
                            Reject
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                ) : (
                  <div className={`flex ${m.role === 'player' ? 'justify-start' : 'justify-end'}`}>
                    <div
                      className={`max-w-[85%] px-3.5 py-2 text-sm whitespace-pre-wrap ${
                        m.role === 'player'
                          ? 'bg-bone rounded-xl rounded-bl-sm'
                          : 'bg-pine text-paper rounded-xl rounded-br-sm'
                      }`}
                    >
                      {renderContent(m.content)}
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        </section>

        {/* RG queue */}
        <section className="min-w-0">
          <h2 className="px-4 py-3 border-b border-line font-bold text-sm">Responsible gambling</h2>
          <div className="divide-y divide-line/60 max-h-[65vh] overflow-y-auto" data-testid="rg-queue">
            {flags.length === 0 && (
              <p className="p-4 text-sm text-dim">
                No open flags. Every player message is screened automatically.
              </p>
            )}
            {flags.map((f) => (
              <div key={f.id} className="px-4 py-3" data-testid={`rg-flag-${f.id}`}>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-sm truncate">{f.player?.name ?? 'Unknown player'}</span>
                  <span className={`${chip} ${SEVERITY[f.severity]}`}>{f.severity}</span>
                </div>
                <p className="text-xs text-char/80 mt-1 leading-relaxed">{f.reason}</p>
                <div className="flex items-center justify-between mt-2">
                  <span className="text-xs text-dim">{f.status}</span>
                  {f.status === 'open' && (
                    <button
                      onClick={() => reviewFlag(f.id)}
                      className="px-2.5 py-1 rounded-md border border-line text-xs font-semibold hover:bg-bone transition-colors"
                    >
                      Mark reviewed
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
