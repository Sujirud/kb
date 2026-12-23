import type { ViewProps } from '@kb/core';
import { useState, type KeyboardEvent, type ReactNode } from 'react';
import { LABEL, type Card } from './component.ts';
import './flashcards.css';

// The turned card goes by its id, so a card added before it while the note is open does not show its back; a card
// kb fmt has not given an id yet goes by its place.
const keyOf = (card: Card, at: number) => card.id ?? String(at);

const hints = { front: 'กดหรือเว้นวรรคเพื่อพลิก', back: 'กดเพื่อพลิกกลับ' };

export default function Flashcards({ data: { children: cards }, markdown }: ViewProps<Record<string, never>, Card[], ReactNode>) {
  const [state, setState] = useState<{ at: number; turned?: string }>({ at: 0 });
  // A note that changes while it is open may have fewer cards than before.
  const at = Math.min(state.at, cards.length - 1);
  const card = cards[at];
  const key = keyOf(card, at);
  const turned = state.turned === key;
  const count = cards.length;

  // Another card always shows its front first.
  const go = (to: number) => {
    if (to >= 0 && to < count) setState({ at: to });
  };
  const turn = () => setState({ at, turned: turned ? undefined : key });
  // The arrow keys move between cards wherever the focus is in the tray; with a modifier they are the browser's.
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    if (event.key === 'ArrowRight') go(at + 1);
    if (event.key === 'ArrowLeft') go(at - 1);
  };
  const [shown, hidden] = turned ? (['back', 'front'] as const) : (['front', 'back'] as const);

  return (
    <section className="tray" aria-label={LABEL} onKeyDown={onKeyDown}>
      <div className="tray-head">
        <p className="kicker">{LABEL}</p>
        {count > 1 && <span className="tray-count">{at + 1} / {count}</span>}
      </div>
      <button type="button" className={`flashcard${turned ? ' is-turned' : ''}`} aria-pressed={turned} onClick={turn}>
        <span className="flashcard-side">{turned ? 'ด้านหลัง' : 'ด้านหน้า'}</span>
        <span className="flashcard-face">
          {/* Turning the card, or moving to another, reads out the side that shows. */}
          <span className={`flashcard-text is-${shown}`} aria-live="polite">{markdown(card[shown])}</span>
          <span className="flashcard-hint">{hints[shown]}</span>
        </span>
        {/* The other side takes its room unseen, so the card keeps the height of its longer side as it turns and
            the buttons below stay under the reader's finger. */}
        <span className="flashcard-face" aria-hidden="true">
          <span className={`flashcard-text is-${hidden}`}>{markdown(card[hidden])}</span>
          <span className="flashcard-hint">{hints[hidden]}</span>
        </span>
      </button>
      {count > 1 && (
        <div className="flashcards-foot">
          {/* aria-disabled rather than disabled keeps the focus on a button that reaches the end. */}
          <button type="button" className="btn" aria-disabled={at === 0 || undefined} onClick={() => go(at - 1)}>ก่อนหน้า</button>
          <button type="button" className="btn" aria-disabled={at === count - 1 || undefined} onClick={() => go(at + 1)}>ถัดไป</button>
        </div>
      )}
    </section>
  );
}
