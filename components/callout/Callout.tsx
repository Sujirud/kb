import type { KbNode, ViewProps } from '@kb/core';
import type { ReactNode } from 'react';
import { typeNames } from './component.ts';
import './callout.css';

type Type = keyof typeof typeNames;

const stroke = { fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;

const icons: Record<Type, ReactNode> = {
  note: <svg viewBox="0 0 24 24" {...stroke} aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 11v5M12 8h.01" /></svg>,
  tip: (
    <svg viewBox="0 0 24 24" {...stroke} aria-hidden="true">
      <path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.6 10.8c.6.5 1 1.2 1 2V16h5.2v-.2c0-.8.4-1.5 1-2A6 6 0 0 0 12 3Z" />
    </svg>
  ),
  warning: <svg viewBox="0 0 24 24" {...stroke} aria-hidden="true"><path d="M12 4 2.5 20h19L12 4Z" /><path d="M12 10v4M12 17h.01" /></svg>,
};

export default function Callout({ data: { attributes, children }, markdown }: ViewProps<{ type: Type; title?: string }, KbNode[], ReactNode>) {
  const { type, title } = attributes;
  return (
    // The icon and colour show the type only to the eye; an author's title hides it from the heading, so the box names it.
    <div className={`callout callout-${type}`} role="note" aria-label={title === undefined ? undefined : typeNames[type]}>
      <p className="callout-title">
        {icons[type]}
        {title ?? typeNames[type]}
      </p>
      {markdown(children)}
    </div>
  );
}
