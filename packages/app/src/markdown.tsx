import { componentOf, linkAnchor, linkText, resolveLink, type Footnote, type KbNode, type LinkIndex, type Note, type SomeComponent, type WikiLink } from '@kb/core';
import { createContext, Fragment, useContext, useId, useMemo, type CSSProperties, type ReactNode } from 'react';
import { ComponentTag, NoteFile, registry } from './components.tsx';
import { BackIcon } from './icons.tsx';
import { followLink, noteHref } from './router.ts';
import { fileUrl, useRevision, useRevisions, widgetUrl } from './vault.ts';
import { widgetLibraries } from './widgets.ts';

const Notes = createContext<LinkIndex | undefined>(undefined);

/** A footnote's number, and which of the references to it this one is, both from 1. */
interface RefPlace {
  number: number;
  nth: number;
}
/** The place of each reference to a footnote readers see, and the id of the heading of the footnotes. */
const Footnotes = createContext<{ refs: Map<KbNode, RefPlace>; heading: string } | undefined>(undefined);

/**
 * The body of a note as React elements, and its footnotes after it. A component's tag or fence is shown by its view;
 * any other tag shows its content. Links to other notes find them in `notes`, the notes of the list.
 */
export function NoteBody({ note, notes }: { note: Note; notes: LinkIndex }) {
  const heading = useId();
  const refs = useMemo(
    () => new Map(note.footnotes.flatMap((footnote, i) => footnote.refs.map((ref, k): [KbNode, RefPlace] => [ref, { number: i + 1, nth: k + 1 }]))),
    [note],
  );
  return (
    <Notes.Provider value={notes}>
      <Footnotes.Provider value={{ refs, heading }}>
        <NoteFile value={{ path: note.path, issues: note.issues }}>
          <div className="prose">{nodes(note.body.children)}</div>
          {note.footnotes.length > 0 && <FootnoteList footnotes={note.footnotes} heading={heading} />}
        </NoteFile>
      </Footnotes.Provider>
    </Notes.Provider>
  );
}

function nodes(list: KbNode[]): ReactNode[] {
  return list.map((node, i) => render(node, i));
}

function render(node: KbNode, key: number): ReactNode {
  const component = componentOf(registry, node);
  if (component) return <VaultComponent key={key} component={component} node={node} />;
  const a = node.attributes;
  const inner = () => nodes(node.children);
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
    case 'wikilink':
      return <NoteLink key={key} link={a as unknown as WikiLink} />;
    case 'footnote-ref':
      return <FootnoteRef key={key} node={node} />;
    case 'footnote':
      // A definition shows in the footnotes after the note's text.
      return null;
    case 'image': {
      const label = { alt: String(a.alt ?? ''), title: optional(a.title) };
      // Core gives a file only to a picture in the note's folder; kb check reports any other, which shows its alt text.
      return node.files?.src !== undefined ? <VaultImage key={key} path={node.files.src} {...label} /> : <img key={key} {...label} />;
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

/**
 * A component's tag or fence, with the URLs of the files in the note's folder that its attributes name. Each URL
 * changes only when its own file does, so a widget's document loads again for its HTML file and not for its data.
 */
function VaultComponent({ component, node }: { component: SomeComponent; node: KbNode }) {
  const files = Object.entries(node.files ?? {});
  const revisions = useRevisions(files.map(([, path]) => path));
  const file = (attribute: string) => {
    const at = files.findIndex(([name]) => name === attribute);
    if (at === -1) throw new Error(`The ${attribute} attribute names no file in the note's folder.`);
    return { path: files[at][1], revision: revisions[at] };
  };
  const documentUrl = (attribute: string) => {
    const { path, revision } = file(attribute);
    if (!path.endsWith('.html')) throw new Error(`The ${attribute} attribute names no HTML file.`);
    return widgetUrl(path, widgetLibraries(component, node), revision);
  };
  const noteFileUrl = (attribute: string) => {
    const { path, revision } = file(attribute);
    return fileUrl(path, revision);
  };
  return <ComponentTag component={component} node={node} markdown={nodes} documentUrl={documentUrl} fileUrl={noteFileUrl} />;
}

/**
 * A link to a note, and to one of its headings. A link to a note the list does not have, which kb check reports or
 * which is a draft on the website, shows its text without leading anywhere.
 */
function NoteLink({ link }: { link: WikiLink }) {
  const resolved = resolveLink(link.target, useContext(Notes)!);
  if (resolved === undefined || 'ambiguous' in resolved) return linkText(link);
  const anchor = linkAnchor(link);
  const href = `${noteHref(resolved.note.slug)}${anchor === undefined ? '' : `#${encodeURIComponent(anchor)}`}`;
  return <a href={href} onClick={followLink}>{linkText(link, resolved.note)}</a>;
}

const refId = ({ number, nth }: RefPlace) => (nth === 1 ? `fnref-${number}` : `fnref-${number}-${nth}`);

/** A reference to a footnote as its number, which leads to the footnote; one without a definition, which kb check reports, shows as written. */
function FootnoteRef({ node }: { node: KbNode }) {
  const footnotes = useContext(Footnotes)!;
  const place = footnotes.refs.get(node);
  if (place === undefined) return `[^${String(node.attributes.label)}]`;
  return (
    <sup className="fn-ref" id={refId(place)}>
      <a href={`#fn-${place.number}`} aria-describedby={footnotes.heading}>{place.number}</a>
    </sup>
  );
}

/** The footnotes in the order of their numbers, each with a link back to every reference to it. */
function FootnoteList({ footnotes, heading }: { footnotes: Footnote[]; heading: string }) {
  return (
    <section className="footnotes" aria-labelledby={heading}>
      <h2 className="kicker" id={heading}>เชิงอรรถ</h2>
      {/* Safari does not tell screen readers that a list without list-style is a list. */}
      <ol role="list">
        {footnotes.map((footnote, i) => (
          <li key={footnote.label} id={`fn-${i + 1}`}>
            <span className="fn-num"><span>{i + 1}</span></span>
            <p>
              {nodes(footnote.content)}
              {footnote.refs.map((_, k) => (
                <Fragment key={k}>
                  {' '}
                  <a className="fn-back" href={`#${refId({ number: i + 1, nth: k + 1 })}`} aria-label={`กลับไปที่จุดอ้างอิง ${i + 1}${footnote.refs.length > 1 ? ` ที่ ${k + 1}` : ''}`}>
                    <BackIcon />
                  </a>
                </Fragment>
              ))}
            </p>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** A picture from the vault, fetched again only when its own file changes. */
function VaultImage({ path, alt, title }: { path: string; alt: string; title?: string }) {
  return <img src={fileUrl(path, useRevision(path))} alt={alt} title={title} />;
}
