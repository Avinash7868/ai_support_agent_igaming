import type { ReactNode } from 'react';

/**
 * Chat messages are plain text, but the model occasionally emits **bold**.
 * Render that emphasis instead of showing raw asterisks; everything else
 * stays literal text (no markdown engine, no HTML injection surface).
 */
export function renderContent(content: string): ReactNode[] {
  return content
    .split(/\*\*(.+?)\*\*/g)
    .map((part, i) => (i % 2 === 1 ? <strong key={i}>{part}</strong> : part));
}
