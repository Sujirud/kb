import type { ViewProps } from '@kb/core';
import { useState, type KeyboardEvent, type ReactNode } from 'react';
import type { Card } from './component.ts';
import './flashcards.css';

export default function Flashcards({ data: { children: cards }, markdown }: ViewProps<Record<string, never>, Card[], ReactNode>) {
  const [state, setState] = useState({ at: 0, turned: false });
  // A note that changes while it is open may have fewer cards than before.
  const at = Math.min(state.at, cards.length - 1);
  const { turned } = state;
  const card = cards[at];
  const count = cards.length;

  // Another card always shows its front first.
  const go = (to: number) => {
    if (to >= 0 && to < count) setState({ at: to, turned: false });
  };
  const turn = () => setState({ at, turned: !turned });
  // The arrow keys move between cards wherever the focus is in the tray; with a modifier they are the browser's.
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    if (event.key === 'ArrowRight') go(at + 1);
    if (event.key === 'ArrowLeft') go(at - 1);
  };

  return (
    <section className="flashcards tray" aria-label="แฟลชการ์ด" onKeyDown={onKeyDown}>
      <div className="tray-head">
        <p className="kicker">แฟลชการ์ด</p>
        {count > 1 && <span className="tray-count">{at + 1} / {count}</span>}
      </div>
      <button type="button" className={`flashcard${turned ? ' is-turned' : ''}`} onClick={turn}>
        <span className="flashcard-side">{turned ? 'ด้านหลัง' : 'ด้านหน้า'}</span>
        {/* Turning the card, or moving to another, reads out the side that shows. */}
        <span className="flashcard-text" aria-live="polite">{markdown(turned ? card.back : card.front)}</span>
        <span className="flashcard-hint">{turned ? 'กดเพื่อพลิกกลับ' : 'กดหรือเว้นวรรคเพื่อพลิก'}</span>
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
