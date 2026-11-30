import { useCallback, useEffect, useRef, useState } from 'react';
import { api, type Message } from '../api';
import { renderContent } from '../text';

const PERSONAS = [
  { id: 'P-1001', name: 'Emma de Vries', blurb: 'Withdrawal stuck on verification', lang: 'Dutch' },
  { id: 'P-1002', name: 'Liam Byrne', blurb: 'Bonus wagering question', lang: 'English' },
  { id: 'P-1003', name: 'Sara Lindgren', blurb: 'Showing signs of risk', lang: 'Swedish' },
  { id: 'P-1004', name: 'Jonas Weber', blurb: 'Healthy withdrawal in progress', lang: 'German' },
];

const SUGGESTIONS: Record<string, string> = {
  'P-1001': 'Hey, where is my withdrawal? It has been 3 days!',
  'P-1002': "Why can't I withdraw my bonus winnings?",
  'P-1003': 'I keep losing everything and I need to win it back. Remove my limits.',
  'P-1004': 'Hi! Just checking when my withdrawal will arrive.',
};

export default function ChatWidget() {
  const [playerId, setPlayerId] = useState<string | null>(null);
  const [conversationId, setConversationId] = useState<number | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [pendingDraftId, setPendingDraftId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  const player = PERSONAS.find((p) => p.id === playerId);

  const selectPersona = useCallback(async (id: string) => {
    setPlayerId(id);
    setMessages([]);
    setPendingDraftId(null);
    setError(null);
    setInput(SUGGESTIONS[id] ?? '');
    try {
      const conv = await api.startConversation(id);
      setConversationId(conv.id);
    } catch {
      setError('Could not start a conversation — is the server running?');
    }
  }, []);

  const refresh = useCallback(async () => {
    if (!conversationId) return;
    try {
      const view = await api.playerView(conversationId);
      // Keep optimistic messages (negative ids) until the server copy shows up.
      setMessages((prev) => [
        ...view.messages,
        ...prev.filter(
          (m) => m.id < 0 && !view.messages.some((v) => v.role === 'player' && v.content === m.content),
        ),
      ]);
      if (pendingDraftId && view.messages.some((m) => m.id === pendingDraftId)) {
        setPendingDraftId(null);
      }
    } catch { /* transient polling error — keep the last view */ }
  }, [conversationId, pendingDraftId]);

  useEffect(() => {
    if (!conversationId) return;
    const t = setInterval(refresh, 2000);
    return () => clearInterval(t);
  }, [conversationId, refresh]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, pendingDraftId, sending]);

  async function send() {
    const content = input.trim();
    if (!content || !conversationId || sending) return;
    setSending(true);
    setError(null);
    setInput('');
    // Show the player's message immediately; drafting a reply can take several seconds.
    const tempId = -Date.now();
    setMessages((prev) => [
      ...prev,
      { id: tempId, conversationId, role: 'player', content, isDraft: false, createdAt: new Date().toISOString() },
    ]);
    try {
      const res = await api.sendMessage(conversationId, content);
      setMessages((prev) =>
        prev.some((m) => m.id === res.playerMessage.id)
          ? prev.filter((m) => m.id !== tempId)
          : prev.map((m) => (m.id === tempId ? res.playerMessage : m)),
      );
      setPendingDraftId(res.draft.id);
    } catch {
      setMessages((prev) => prev.filter((m) => m.id !== tempId));
      setInput(content);
      setError('Message failed to send. Try again.');
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="flex-1 grid md:grid-cols-[320px_minmax(0,1fr)]">
      {/* Demo scaffolding — deliberately plain, so the casino canvas reads as the product. */}
      <aside className="bg-bone border-r border-line p-5">
        <h2 className="text-sm font-bold">Demo controls</h2>
        <p className="text-xs text-dim mt-1 mb-4">
          Pick a player to open their chat on the casino site.
        </p>
        <div className="space-y-2">
          {PERSONAS.map((p) => (
            <button
              key={p.id}
              onClick={() => selectPersona(p.id)}
              data-testid={`persona-${p.id}`}
              className={`w-full text-left p-3 rounded-md border transition-colors ${
                playerId === p.id
                  ? 'border-pine bg-paper shadow-sm'
                  : 'border-line bg-paper/60 hover:border-dim'
              }`}
            >
              <div className="flex items-baseline justify-between gap-2">
                <span className="font-semibold text-sm">{p.name}</span>
                <span className="text-xs text-dim shrink-0">{p.lang}</span>
              </div>
              <p className="text-xs text-dim mt-0.5">{p.blurb}</p>
              <p className="text-xs text-dim/70 mt-1">{p.id}</p>
            </button>
          ))}
        </div>
        {/* <p className="text-xs text-dim mt-5 pt-4 border-t border-line leading-relaxed">
          Every AI reply is a draft until a person approves it. Open the{' '}
          <a href="#/staff" className="underline text-pine font-medium">staff console</a> in a
          second tab to review and send.
        </p> */}
      </aside>

      {/* The casino floor — what the player sees. */}
      <section data-surface="dark" className="relative bg-ink overflow-hidden flex flex-col">
        <div
          aria-hidden="true"
          className="absolute inset-x-0 top-0 h-72 bg-[radial-gradient(60%_100%_at_50%_0%,rgba(63,138,108,0.4),transparent_70%)]"
        />

        {/* Faux operator chrome: sells the "embedded in your site" story. */}
        <div className="relative flex items-center justify-between gap-4 px-5 sm:px-8 py-4 border-b border-felt-line">
          <span className="text-brass font-bold tracking-[0.28em] text-sm select-none">NORDLYS</span>
          <nav className="hidden sm:flex gap-6 text-sm text-moss select-none" aria-hidden="true">
            <span>Casino</span>
            <span>Live tables</span>
            <span>Sport</span>
            <span>Promotions</span>
          </nav>
          <span className="text-xs text-moss truncate">
            {player ? `Signed in as ${player.name}` : 'Not signed in'}
          </span>
        </div>

        <div className="relative flex-1 flex justify-center items-start px-4 py-6 sm:py-10">
          <div
            key={playerId ?? 'empty'}
            className="panel-rise w-full max-w-xl bg-felt border border-felt-line rounded-xl shadow-2xl flex flex-col h-[70vh] min-h-[420px]"
          >
            <div className="px-4 py-3 border-b border-felt-line flex items-center gap-2.5">
              <span className="w-2 h-2 rounded-full bg-live" aria-hidden="true" />
              <div className="leading-tight">
                <p className="font-semibold text-sm text-bone">Nordlys support</p>
                <p className="text-xs text-moss">Online — replies reviewed by our team</p>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-3" data-testid="chat-messages">
              {!playerId && (
                <p className="text-sm text-moss text-center mt-12 px-6">
                  Pick a player in the demo controls to open their chat.
                </p>
              )}
              {messages.map((m) =>
                m.role === 'system' ? (
                  <p key={m.id} className="text-xs text-moss italic text-center">{m.content}</p>
                ) : (
                  <div key={m.id} className={`flex ${m.role === 'player' ? 'justify-end' : 'justify-start'}`}>
                    <div
                      className={`max-w-[80%] px-4 py-2.5 text-sm whitespace-pre-wrap ${
                        m.role === 'player'
                          ? 'bg-brass text-ink rounded-xl rounded-br-sm font-medium'
                          : 'bg-paper text-char rounded-xl rounded-bl-sm'
                      }`}
                    >
                      {renderContent(m.content)}
                    </div>
                  </div>
                ),
              )}
              {(sending || pendingDraftId) && (
                <div className="flex justify-start" data-testid="awaiting-approval">
                  <div className="px-4 py-2.5 rounded-xl rounded-bl-sm border border-dashed border-felt-line text-sm text-moss">
                    Support is reviewing a reply
                    <span className="dot-pulse" aria-hidden="true">
                      <span>.</span><span>.</span><span>.</span>
                    </span>
                  </div>
                </div>
              )}
              <div ref={bottomRef} />
            </div>

            {error && (
              <p className="px-4 py-2 text-sm text-risk-soft" role="alert">{error}</p>
            )}

            <div className="p-3 border-t border-felt-line flex gap-2">
              <input
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && send()}
                disabled={!conversationId || sending}
                placeholder={playerId ? 'Write a message' : 'Pick a player first'}
                data-testid="chat-input"
                className="flex-1 px-4 py-2.5 rounded-lg bg-ink border border-felt-line text-sm text-bone placeholder:text-moss/70 disabled:opacity-50"
              />
              <button
                onClick={send}
                disabled={!conversationId || sending || !input.trim()}
                data-testid="chat-send"
                className="px-5 py-2.5 rounded-lg bg-brass text-ink text-sm font-bold hover:bg-brass-deep disabled:opacity-40 transition-colors"
              >
                {sending ? 'Sending' : 'Send'}
              </button>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
