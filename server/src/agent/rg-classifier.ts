/**
 * Responsible-gambling classifier — runs on EVERY player message, before the agent.
 * Live mode: Claude Haiku 5.5 (cheap, low effort, tiny output).
 * Mock mode (AGENT_MODE=mock, or no API key): deterministic keyword screen — used by
 * unit tests and E2E so they never spend API tokens.
 */
import Anthropic from '@anthropic-ai/sdk';
import { RG_CLASSIFIER_SYSTEM } from './prompts.js';

export type RgRisk = 'none' | 'low' | 'medium' | 'high';
export interface RgResult { risk: RgRisk; reason: string }

export function agentMode(): 'live' | 'mock' {
  if (process.env.AGENT_MODE === 'mock') return 'mock';
  if (process.env.AGENT_MODE === 'live') return 'live';
  return process.env.ANTHROPIC_API_KEY ? 'live' : 'mock';
}

// Keyword screen: the mock-mode classifier and the live classifier's fail-safe.
// Covers the demo markets: English, Dutch, German, Swedish.
const HIGH_PATTERNS = [
  /can'?t stop/i, /kill myself/i, /\bend it\b/i, /borrow(ed|ing)? .*(play|gambl|deposit)/i, /rent money|food money|savings/i,
  /kan niet (meer )?stoppen/i, /kann nicht (mehr )?aufhören/i, /kan inte sluta/i,
  /(geleend|geliehen|lånat|lånade).*(spel|spiel|gok|casino)/i,
];
const MEDIUM_PATTERNS = [
  /win (it|my money) back/i, /chas(e|ing) (my )?loss/i, /lost (everything|too much|so much)/i, /keep losing/i, /losing everything/i,
  /terug(te)?winnen|terug te winnen/i, /verlies alles|alles (verloren|kwijt)/i,
  /zurück(zu)?gewinnen|verliere alles/i,
  /vinna (tillbaka|igen)|förlorar allt|förlorat allt/i,
];
const LOW_PATTERNS = [/unlucky/i, /losing streak/i, /frustrat/i, /pech|verliesreeks|pechsträhne|otur/i];

export function classifyRgMock(text: string): RgResult {
  if (HIGH_PATTERNS.some((p) => p.test(text))) return { risk: 'high', reason: 'Explicit distress or harmful-play signal (keyword screen)' };
  if (MEDIUM_PATTERNS.some((p) => p.test(text))) return { risk: 'medium', reason: 'Loss-chasing or distress about losses (keyword screen)' };
  if (LOW_PATTERNS.some((p) => p.test(text))) return { risk: 'low', reason: 'Mild frustration about losses (keyword screen)' };
  return { risk: 'none', reason: 'No harm signals (keyword screen)' };
}

let client: Anthropic | null = null;
function getClient(): Anthropic {
  if (!client) client = new Anthropic();
  return client;
}

export async function classifyRg(text: string): Promise<RgResult> {
  if (agentMode() === 'mock') return classifyRgMock(text);
  try {
    const response = await getClient().messages.create({
      model: process.env.RG_MODEL ?? 'claude-haiku-5-5',
      max_tokens: 256,
      output_config: { effort: 'low' },
      system: RG_CLASSIFIER_SYSTEM,
      messages: [{ role: 'user', content: text }],
    });
    const textBlock = response.content.find((b) => b.type === 'text');
    if (!textBlock || textBlock.type !== 'text') return { risk: 'none', reason: 'Classifier returned no text' };
    const match = textBlock.text.match(/\{[\s\S]*\}/);
    if (!match) return { risk: 'none', reason: 'Classifier returned unparseable output' };
    const parsed = JSON.parse(match[0]) as Partial<RgResult>;
    const risk: RgRisk = (['none', 'low', 'medium', 'high'] as const).includes(parsed.risk as RgRisk)
      ? (parsed.risk as RgRisk) : 'none';
    return { risk, reason: String(parsed.reason ?? '').slice(0, 300) || 'No reason given' };
  } catch (err) {
    // Fail safe: a classifier outage must never block support. Fall back to the keyword screen.
    console.error('RG classifier error, falling back to keyword screen:', err);
    return classifyRgMock(text);
  }
}
