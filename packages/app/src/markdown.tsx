import type { KbNode } from '@kb/core';
import { Fragment, type CSSProperties, type ReactNode } from 'react';
import { fileUrl, useRevision } from './vault.ts';

/** The body of a note as React elements: Markdown only; tags show their content. */
export function NoteBody({ body }: { body: KbNode }) {
  return <>{children(body)}</>;
}

function children(node: KbNode): ReactNode[] {
  return node.children.map((child, i) => render(child, i));
}

function render(node: KbNode, key: number): ReactNode {
  const a = node.attributes;
  const inner = () => children(node);
  switch (node.type) {
    case 'text':
      return String(a.content ?? '');
    case 'softbreak':
      return '\n';
    case 'hardbreak':
      return <br key={key} />;
    case 'paragraph':
      return <p key={key}>{inner()}</p>;
    case 'heading': {
      // Core gives the level readers see, 2 to 6.
      const level = Number(a.level);
      const Heading = `h${level}` as 'h2';
      return <Heading key={key} id={String(a.id)}>{level === 2 ? <span className="hl">{inner()}</span> : inner()}</Heading>;
    }
    case 'strong':
      return <strong key={key}>{inner()}</strong>;
    case 'em':
      return <em key={key}>{inner()}</em>;
    case 's':
      return <s key={key}>{inner()}</s>;
    case 'code':
      return <code key={key}>{String(a.content ?? '')}</code>;
    case 'link':
      return <a key={key} href={String(a.href ?? '')} title={optional(a.title)}>{inner()}</a>;
    case 'image': {
      const label = { alt: String(a.alt ?? ''), title: optional(a.title) };
      // Core gives a file only to a picture in the note's folder; kb check reports any other, which shows its alt text.
      return typeof a.file === 'string' ? <VaultImage key={key} path={a.file} {...label} /> : <img key={key} {...label} />;
    }
    case 'list':
      return a.ordered ? <ol key={key}>{inner()}</ol> : <ul key={key}>{inner()}</ul>;
    case 'item':
      return <li key={key}>{inner()}</li>;
    case 'blockquote':
      return <blockquote key={key}>{inner()}</blockquote>;
    case 'hr':
      return <hr key={key} />;
    case 'fence':
      return (
        <pre key={key} data-lang={optional(a.language)}>
          <code>{String(a.content ?? '')}</code>
        </pre>
      );
    case 'table':
      return <div key={key} className="table-wrap"><table>{inner()}</table></div>;
    case 'thead':
      return <thead key={key}>{inner()}</thead>;
    case 'tbody':
      return <tbody key={key}>{inner()}</tbody>;
    case 'tr':
      return <tr key={key}>{inner()}</tr>;
    case 'th':
      return <th key={key} style={align(a.align)}>{inner()}</th>;
    case 'td':
      return <td key={key} style={align(a.align)}>{inner()}</td>;
    case 'variable':
      return null;
    default:
      return <Fragment key={key}>{inner()}</Fragment>;
  }
}

const optional = (value: unknown) => (typeof value === 'string' && value !== '' ? value : undefined);

const align = (value: unknown): CSSProperties | undefined =>
  value === 'left' || value === 'center' || value === 'right' ? { textAlign: value } : undefined;

/** A picture from the vault, fetched again only when its own file changes. */
function VaultImage({ path, alt, title }: { path: string; alt: string; title?: string }) {
  return <img src={fileUrl(path, useRevision(path))} alt={alt} title={title} />;
}
