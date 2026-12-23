# Writing notes

How to write and edit notes in `notes/`. Edit nothing outside `notes/` unless the owner approves it first; `docs/system.md` covers that work.

## Before you write

Look for a note on the same topic first, and extend it rather than start a second one. Search lists the notes that match, best first, each with its path, title and summary:

```bash
npx --no kb search "tcp handshake"
```

Search in the words a reader would use, Thai or English, and again in the other language when the first finds nothing that fits. It ranks a match in a title, an alias or a summary above one in the body, and leaves out the notes that score far below the best match.

Then see which components a note can use, one line each by category:

```bash
npx --no kb catalog
```

Before you use one, read its page: its attributes, the tags that go inside it, when to use it and when not to, and examples that pass the check, each with the files it uses in the note's folder.

```bash
npx --no kb catalog <name>
```

## Where a note lives

- A note is a folder holding one `index.md`: `notes/<topic>/<slug>/index.md`. Topic folders only group notes and can nest; a note directly under `notes/` is allowed and is listed as unsorted.
- The note's folder name is its slug, and its URL on the public website is `/<slug>/`, without the topic folders. A slug is unique across the whole knowledge base, and a few names are reserved for the app's own paths: `npx --no kb check` reports a slug that uses one, and names them all.
- Names of every file and folder under `notes/` use only lowercase `a-z`, digits and `-`, plus the file extension. Thai belongs in `title`, never in a name.
- A note never sits inside another note, and the only Markdown file in a note's folder is `index.md`; any other `.md` file is an error.
- Files the note uses, such as images, widgets and their data, go in its own folder (for example `assets/diagram.svg`, `widgets/packet-loss.html` or `data/loss.csv`). Every file in the folder is published with the note. Large data files and images stay out of the repository.

Move a note to another topic, or rename its folder, with `npx --no kb mv` and paths from `notes/`:

```bash
npx --no kb mv networking/tcp-handshake protocols/tcp-3way
```

A new folder name is a new slug, so the note's URL changes too: kb mv writes the new slug into every link that names the note by the old one, and names each note it changed. Tell the owner about a new slug, since a link to the old URL that someone shared stops working. kb mv refuses, and changes nothing, when something is already at the new path, or when kb check would report it, as it does a Thai name or a slug that another note has. A topic folder moves as a plain folder, since no link or URL names it.

## Frontmatter

```yaml
---
title: TCP handshake
summary: ทำไม TCP ต้องยืนยันการเชื่อมต่อ 3 ขั้นก่อนส่งข้อมูล
tags: [networking, tcp]
aliases: [three-way handshake]
draft: true
---
```

- `title` (required): the note's name as readers see it.
- `summary` (required): one sentence on what the note explains. It is the page description on the public website and the line under the title in note lists.
- `tags`, `aliases` (optional): lists of strings. Tags show under the summary on the note's page, and search finds the note by them as by its summary; aliases are other names a link may use for the note, and search finds the note by them as by its title. Give a note on an English term its Thai transliteration as an alias, or the reverse, since search cannot tell that `รีเคอร์ชัน` is `recursion`.
- `draft` (optional): `true` keeps the note off the public website. The file itself is still in the public repository.

## The body

- Write one paragraph per line.
- The title is the page's only first-level heading, so sections start at `##`. A `#` in the body is shown as a second-level heading anyway.
- A sentence before every image, diagram and widget says what to notice in it, or, before a widget, what to try.
- Every image has alt text and a path from the note's folder, such as `assets/diagram.svg`; `npx --no kb check` reports an image from another website, from the root (`/`), from outside the folder (`..`) or with no file, since the website publishes only the note's own folder.
- Code blocks are fenced and name their language, such as ` ```bash `.
- Write no personal information: the repository and its history are public.

Supported Markdown: headings, paragraphs, bold, italic, strikethrough (`~~text~~`), inline code, fenced code, links, images, nested ordered and unordered lists, tables, blockquotes, horizontal rules and footnotes (see Footnotes).

HTML, task lists (`- [ ]`), math (`$…$`), headings underlined with `===` and code indented by four spaces are not supported, and show as plain text; `npx --no kb check` does not report them. A bare URL is plain text too: write `<https://…>` or `[text](https://…)` to make it a link.

A heading's anchor is its text in lowercase, with spaces turned into `-` and punctuation dropped; Thai text stays as it is. To fix an anchor, end the heading with `{% #my-id %}`.

## Links

Link to another note by its slug in double brackets. `npx --no kb check` reports a link to a note or a heading that does not exist.

- `[[tcp-handshake]]` shows the note's title.
- `[[tcp-handshake|การจับมือ]]` shows the text after `|`.
- `[[tcp-handshake#สามขั้นตอน]]` links to a heading, written as its text or its anchor, and shows the title and the heading. A heading that ends with `{% #my-id %}` has that anchor, so a link names it as `[[tcp-handshake#my-id]]`.
- You may write a note's title or one of its aliases in place of the slug, as in `[[TCP handshake]]`. `npx --no kb fmt` then writes the slug and keeps what readers see, as `[[tcp-handshake|TCP handshake]]`, so a new title never breaks a link. A title or alias that more than one note has needs the slug.
- In a table, write `|` as `\|`: `[[tcp-handshake\|การจับมือ]]`.
- The text after `|` is plain text: emphasis or code in it splits the link.
- Leave a space between `]]` and a `(` or `[` after it, and never define a Markdown link named like a link, as in `[tcp-handshake]: https://…`, since Markdown reads either as a link of its own. `npx --no kb check` reports each `[[` that did not become a link, and why.
- `[[...]]` in inline code and code fences is plain text.
- An alias must not be another note's slug, title or alias.
- A link from a published note to one with `draft: true` shows as plain text on the website until that note is published, and `npx --no kb check` warns about it. Keep the link, which starts working by itself then, and tell the owner which links lead to drafts.

Each note's page lists the notes that link to it. To see the same list:

```bash
npx --no kb backlinks tcp-handshake
```

## Footnotes

A footnote holds what most readers can skip, such as a source or a detail. Readers see a raised number that leads to the footnote at the end of the note, and a link back from there.

- Write `[^label]` where the footnote belongs, and its definition `[^label]: text` at the end of the note, one footnote per line.
- A label is any text without spaces, used once in the note, such as `[^isn]` or `[^1]`. Readers never see it: footnotes are numbered in the order of their first reference.
- Several references may share one footnote.
- A footnote's text may have emphasis, code and `[[...]]` links, which `npx --no kb check` checks like any other link.
- Put a reference after a Markdown link, as in `[RFC 9293](https://www.rfc-editor.org/rfc/rfc9293)[^isn]`, never inside its brackets, where it stops the link from being one.
- `npx --no kb check` reports a reference without a definition, a definition that nothing refers to, and a label defined twice.

## Components

Components are Markdoc tags, such as `{% name %}` and `{% /name %}` around their content, except those the catalog marks `[code fence]`, which are fenced code blocks in the language of their name, such as ` ```mermaid ` for a diagram. Use only the ones `npx --no kb catalog` lists, with the attributes and child tags their pages give: `npx --no kb check` reports any other tag or attribute, a value the component does not accept, a child tag used outside its component, and a code fence component written as a tag.

- Every tag goes on a line of its own, with no other text on that line. An opening tag with many attributes may run over several lines.
- Never indent a tag or its content to show nesting, not even a tag inside another tag. Inside a list item, indent both as far as the item's text.
- Leave a blank line before and after a tag that is not inside another tag.
- Attributes hold short values, such as a name from a list, a number, a path or a short plain-text heading; sentences go inside the tag.
- Markdoc variables and functions, such as `{% $name %}`, are not supported.
- Tags inside inline code and code fences are plain text.
- A tag whose page lists an `id`, such as a quiz's `{% question %}` or a `{% card %}` of flashcards, carries one that marks it for good across the knowledge base, so whatever is kept about it stays with it when its words change or its note moves. Leave `id` out of a tag you write: `npx --no kb fmt` writes one that no other tag has. Never change an id, and never copy one from an example or another tag; when two tags share an id, `npx --no kb check` reports it, and you delete it from the tag that did not have it first.

```markdoc
{% outer %}
Text inside the outer tag.

{% inner title="Short value" %}
Text inside the inner tag, not indented.
{% /inner %}
{% /outer %}
```

Paper cannot run a widget's script, so every widget also has a form for paper: text inside its tag that says what the widget shows, with its numbers, a picture of it that its script draws with `kb.onExport`, or both. A widget that draws something, such as a chart, gives both. `npx --no kb check` reports a widget with neither, and `npx --no kb catalog widget` shows how to write each. It also reads each widget's data file as the widget gets it, and reports the line where a CSV or JSON file cannot be read. A widget's `libs` name libraries in `vendor/`, and kb check lists them when one is missing; adding a library needs the owner's approval.

Before writing a widget, look for one like it in other notes, and build on how it is made: the first command lists every note's widgets with their sizes and libraries. The second lists where notes use a component, by note and line, to see how real notes write it.

```bash
npx --no kb widgets
```

```bash
npx --no kb usages callout
```

## After you write

Format the notes you touched. `npx --no kb fmt` makes line endings LF, writes the slug into links that name a note by its title or an alias, takes the indentation off tags and their content, puts a blank line around each top-level tag, orders attributes as the component's page lists them and writes an id on each tag that needs one, and changes nothing else. It names each file it changed.

```bash
npx --no kb fmt notes/programming/git-merge-conflict
```

Then run the check over the whole knowledge base, or only the notes you touched, and fix every error until it reports none. An error whose last line starts with `Fix:` is fixed by that command; any other ends with `See:` and the place that explains the rule. A warning is something you may have meant, which the owner should know about: leave it, and tell the owner about each one.

```bash
npx --no kb check
```

```bash
npx --no kb check notes/programming/git-merge-conflict
```

Each error names the place and the rule and says what is wrong; most end with where to read more or the command that fixes it:

```text
notes/programming/git-merge-conflict/index.md:1:1 error frontmatter/missing-field
  Frontmatter needs "summary", one sentence on what the note explains.
  See: docs/writing.md#frontmatter
```

The command exits with 0 when there are no errors, 1 when there are, and 2 when it was used wrongly (for example, run outside the knowledge base). Then tell the owner which files you changed. Do not commit.
