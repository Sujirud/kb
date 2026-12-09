import type { KbNode } from '@kb/core';
import { Fragment, type CSSProperties, type ReactNode } from 'react';
import { fileUrl, useRevision } from './vault.ts';

interface Context {
  /** The folder of the note, for images with a relative path. */
  folder: string;
}

/** The body of a note as React elements: Markdown only; tags show their content. */
export function NoteBody({ body, path }: { body: KbNode; path: string }) {
  return <>{children(body, { folder: path.slice(0, path.lastIndexOf('/') + 1) })}</>;
}

function children(node: KbNode, context: Context): ReactNode[] {
  return node.children.map((child, i) => render(child, context, i));
}

function render(node: KbNode, context: Context, key: number): ReactNode {
  const a = node.attributes;
  const inner = () => children(node, context);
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
      const src = String(a.src ?? '');
      const file = vaultFile(src, context.folder);
      const label = { alt: String(a.alt ?? ''), title: optional(a.title) };
      return file === undefined ? <img key={key} src={src} {...label} /> : <VaultImage key={key} path={file} {...label} />;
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

/** The vault path of a relative src, which points into the note's folder; undefined for a URL or a site path such as /tcp/. */
function vaultFile(src: string, folder: string): string | undefined {
  if (/^[a-z][a-z0-9+.-]*:|^\//i.test(src)) return undefined;
  const segments: string[] = [];
  for (const segment of `${folder}${src}`.split('/')) {
    if (segment === '..') segments.pop();
    else if (segment !== '.' && segment !== '') segments.push(segment);
  }
  return segments.join('/');
}

/** A picture from the vault, fetched again only when its own file changes. */
function VaultImage({ path, alt, title }: { path: string; alt: string; title?: string }) {
  return <img src={fileUrl(path, useRevision(path))} alt={alt} title={title} />;
}
