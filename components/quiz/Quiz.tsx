import type { KbNode, ViewProps } from '@kb/core';
import { useRef, useState, type ReactNode } from 'react';
import { LABEL, type Option, type Question } from './component.ts';
import './quiz.css';

/** The options a reader chose in a question, and whether the answer shows; nothing is kept once the page closes. */
interface Answer {
  picked: number[];
  shown: boolean;
}

const unanswered: Answer = { picked: [], shown: false };

const rightOnes = (question: Question) => question.options.flatMap((option, i) => (option.correct ? [i] : []));
const isRight = (question: Question, answer: Answer) => {
  const right = rightOnes(question);
  return answer.picked.length === right.length && right.every((i) => answer.picked.includes(i));
};

// Answers go by the question's id, so each stays with its question when the note changes while it is open; a
// question kb fmt has not given an id yet goes by its place.
const keyOf = (question: Question, at: number) => question.id ?? String(at);

// An option's text sits in a button or a label, so a lone paragraph gives up its own box.
const inline = (content: KbNode[]) => (content.length === 1 && content[0].type === 'paragraph' ? content[0].children : content);

export default function Quiz({ data: { children: questions }, markdown }: ViewProps<Record<string, never>, Question[], ReactNode>) {
  const [state, setState] = useState<{ at: number; answers: Record<string, Answer> }>({ at: 0, answers: {} });
  const first = useRef<HTMLElement | null>(null);
  const result = useRef<HTMLParagraphElement>(null);
  // A note that changes while it is open may have fewer questions than before.
  const at = Math.min(state.at, questions.length - 1);
  const question = questions[at];
  const key = keyOf(question, at);
  const answer = state.answers[key] ?? unanswered;
  const several = rightOnes(question).length > 1;
  const count = questions.length;
  const answerOf = (q: Question, i: number) => state.answers[keyOf(q, i)];
  const done = questions.every((q, i) => answerOf(q, i)?.shown);
  const score = questions.filter((q, i) => {
    const given = answerOf(q, i);
    return given?.shown === true && isRight(q, given);
  }).length;

  const answerWith = (next: Answer) => setState(({ answers }) => ({ at, answers: { ...answers, [key]: next } }));
  const go = (to: number) => setState(({ answers }) => ({ at: to, answers }));
  const choose = (i: number) => {
    if (!answer.shown) answerWith({ picked: [i], shown: true });
  };
  const toggle = (i: number) => {
    if (answer.shown) return;
    answerWith({ picked: answer.picked.includes(i) ? answer.picked.filter((p) => p !== i) : [...answer.picked, i], shown: false });
  };
  const check = () => {
    answerWith({ ...answer, shown: true });
    // The button goes once the answer shows, so the focus moves to the result in its place.
    requestAnimationFrame(() => result.current?.focus());
  };
  const again = () => {
    setState({ at: 0, answers: {} });
    requestAnimationFrame(() => first.current?.focus());
  };

  const verdict = (option: Option, i: number): [string, string] | undefined => {
    if (!answer.shown) return undefined;
    if (answer.picked.includes(i)) return option.correct ? ['is-correct', 'ถูก'] : ['is-wrong', 'ผิด'];
    return option.correct ? ['is-missed', 'ข้อที่ถูก'] : undefined;
  };
  const right = answer.shown && isRight(question, answer);

  return (
    <section className="quiz tray" aria-label={LABEL}>
      <div className="tray-head">
        <p className="kicker">{LABEL}</p>
        {count > 1 && <span className="tray-count">{at + 1} / {count}</span>}
      </div>
      {/* Moving to another question reads it out, as turning a card does. */}
      <div className="quiz-prompt" aria-live="polite">{markdown(question.prompt)}</div>
      {several && <p className="quiz-hint">เลือกทุกข้อที่ถูก</p>}
      <ul className={`quiz-options${answer.shown ? ' is-shown' : ''}`}>
        {question.options.map((option, i) => {
          const [mark, word] = verdict(option, i) ?? ['', undefined];
          const text = <span className="quiz-option-text">{markdown(inline(option.content))}</span>;
          const said = word && <span className="quiz-verdict">{word}</span>;
          const ref = i === 0 ? (element: HTMLElement | null) => { first.current = element; } : undefined;
          // A locked option keeps the focus, so the reader stays where they answered.
          return (
            <li key={`${key}-${i}`}>
              {several ? (
                <label className={`quiz-option ${mark}`}>
                  <input
                    ref={ref}
                    type="checkbox"
                    checked={answer.picked.includes(i)}
                    aria-disabled={answer.shown || undefined}
                    onChange={() => toggle(i)}
                  />
                  {text}
                  {said}
                </label>
              ) : (
                <button
                  ref={ref}
                  type="button"
                  className={`quiz-option ${mark}`}
                  aria-disabled={answer.shown || undefined}
                  onClick={() => choose(i)}
                >
                  <span className={`quiz-circle${answer.picked.includes(i) ? ' is-picked' : ''}`} aria-hidden="true" />
                  {text}
                  {said}
                </button>
              )}
            </li>
          );
        })}
      </ul>
      {several && !answer.shown && (
        <button type="button" className="btn btn-primary" disabled={answer.picked.length === 0} onClick={check}>ตรวจคำตอบ</button>
      )}
      <p ref={result} className={`quiz-result${answer.shown ? (right ? ' is-right' : ' is-wrong') : ''}`} role="status" tabIndex={-1}>
        {answer.shown && (right ? 'ถูกต้อง' : question.explain ? 'ยังไม่ถูก ดูคำอธิบายด้านล่าง' : 'ยังไม่ถูก')}
      </p>
      {answer.shown && question.explain && (
        <div className="quiz-explain">
          <p className="quiz-explain-title">คำอธิบาย</p>
          {markdown(question.explain)}
        </div>
      )}
      {(count > 1 || done) && (
        <div className="quiz-foot">
          {count > 1 && (
            <>
              <button type="button" className="btn" aria-disabled={at === 0 || undefined} onClick={() => at > 0 && go(at - 1)}>ก่อนหน้า</button>
              <button type="button" className="btn" aria-disabled={at === count - 1 || undefined} onClick={() => at < count - 1 && go(at + 1)}>ถัดไป</button>
            </>
          )}
          <span className="quiz-end">
            {count > 1 && <span className="quiz-score" role="status">{done && `ถูก ${score} จาก ${count} ข้อ`}</span>}
            {done && <button type="button" className="btn" onClick={again}>ทำใหม่</button>}
          </span>
        </div>
      )}
    </section>
  );
}
