# The system

How kb is built, and the rules for changing anything outside `notes/`. Get the owner's approval before you edit code, docs or configuration; notes follow `docs/writing.md` instead.

## Map

```
notes/                  the knowledge base (see docs/writing.md)
components/<name>/      one folder per component a note can use as a tag or a code fence (see Components)
vendor/<name>.js        a library that widgets can load, one file each (see Widgets), as published, under a comment with its version, source and licence;
                        adding one needs the owner's approval
packages/core/          parse, check and format notes: frontmatter, Markdoc, headings, tags, links, footnotes, the vault model, document blocks
packages/app/src/       the React app, built by Vite into packages/app/dist/
packages/app/node/      the app's Node side: NodeVault, the registry and each component's guide and examples for Node, the local server, widget documents,
                        the app build, the public site build
packages/app/widget/    the helper script and base styles that every widget document gets
packages/cli/           the kb command, run from its .ts source
fixtures/check/<case>/  a small vault and expected.txt, the exact kb check output for it
.github/workflows/      publishes the public website on every push to main
```

- **One core for everything.** The app in the browser, the local server, `kb site` and `kb check` all read notes through `@kb/core`, so what the app shows and what the check accepts cannot drift apart. Core also settles what every reader sees of a note: its topics (the folders above it), its name (`titleOf`: the title, or the slug while the title is missing) each heading's level and id, where a `#` in the body is level 2 because the title is the page's only first-level heading, the note a link reaches and the text it shows (see Links), the number of each footnote (see Footnotes), the order of every list of notes (`byTitle`, by title in Thai order), and the vault path of each file the note uses (`files` on the node, by attribute, such as an image's `src`, and `files` on the note), given only to a file in the note's own folder because the website publishes only that folder. Code outside core takes these from core and never works them out from the path or the frontmatter itself. Core has no Node APIs; it reads files through a `Vault` adapter, and `NodeVault` in `packages/app/node/` is the one for the file system.
- **The CLI depends on the app, never the reverse.** `kb serve` and `kb site` import `@kb/app/node`, so the server and the site build live in the app package; putting them in the CLI would make the two packages import each other.
- **No build step for tools.** Node runs the CLI, core and each `component.ts` straight from TypeScript through type stripping. Only the browser app is built, and `kb serve` rebuilds it whenever its sources, core, `components/` or `package-lock.json` are newer than the build.
- **The vault root** is the nearest folder, from the current directory upwards, that holds `notes/`; the CLI reads components from `components/` in the same folder. That is why every case in `fixtures/check/` works as a vault of its own, with components of its own where it needs them.

## Components

A component is a folder in `components/` whose name is its tag. `component.ts` exports `defineComponent({ ... })` from `@kb/core` as its default, or `defineFence({ ... })` for a component written as a code fence in the language of its name, such as ` ```mermaid `, which has no attributes and whose content is the fence's text; nothing else lists components, so adding the folder is enough for `kb check`, `kb catalog` and, after the rebuild `kb serve` does, the app. A component folder also holds its view (a `.tsx` file, with a stylesheet of its own when it needs one), `guide.md` (when to use it, when not to, common mistakes) and two examples or more in `examples/`, each a piece of a note body, or a folder that holds the piece as `index.md` beside the files it uses, at their paths from the note's folder.

- **The definition**: `name`, `category` and `summary` for the catalog; `attributes`, a Zod object whose `describe` texts become the catalog's attribute table, and whose `refine` over several attributes has a message that finishes "The attributes of name do not fit: …"; `childTags`, the tags used only inside this component, with the schema of their attributes; `children`, an `extract` that reads structured content from the tag's `KbNode` with the schema that content must fit (without it, the content is the child nodes), whose messages finish the sentence "The content of {% name %} does not fit: …", as in `.min(1, 'it needs at least one {% step %}')`, because that is the error an author reads; `files`, the attributes that name files, as `file` for a path in the note's folder, which kb check finds and resolves the way it does an image's, `data` for the path of a data file there, which the view reads with `parseData` and kb check reads the same way, reporting a file it cannot read as `file/unreadable-data` at the place of the problem, once however many tags name it, or `libraries` for a list of names of libraries in `vendor/`, each `vendor/<name>.js`; `checkFiles`, which checks a use against the text of the note files it names, such as a script, for what the schemas cannot see, and returns problems that kb check reports under the rule `<component>/<rule>`; `toDocument`; and `render`, which imports the `.tsx` view lazily. Import `z` from `@kb/core` too, so components and core share one Zod, which core sets up never to compile parsers with `new Function`: the app's CSP forbids eval, and browsers report even Zod's test for it as a violation.
- **One registry for every reader.** `createRegistry` in core checks each definition (folder name, name, fields, child tags that clash with a component) and stops with an error naming the file. On Node, `loadRegistry` (`packages/app/node/components.ts`) builds it from the folders of a root: the CLI's from the vault root, and `kb site`'s from this repository, whose components the app is built with; the app builds it at build time from `components/` of this repository, the vault root in use, with `import.meta.glob` (`packages/app/src/components.tsx`), and loads a view only when a note uses its tag. `loadNote` loads the views a note uses before the note shows, and waits for each view's `prepare` when its module exports one, such as Mermaid's, which draws the note's diagrams, so the note appears whole: a view or a drawing that came later would push the text below it down, after a link to a heading had already scrolled there. A view that sizes itself from the layout, such as a diagram that scrolls when it does not fit, measures in a layout effect and sets the result on its elements, not through state, which would show it a frame too late for the same reason.
- **Checking tags.** `parse` takes the registry and reports a tag no component defines, a code fence component written as a tag, a child tag outside its component, an attribute its schema does not name, a value or a missing attribute the schema rejects (in the words the catalog uses for the type), and content that `children` rejects. Content is read only from a tag with no error in or under it, so one mistake gives one error. The same pass reports Markdoc variables and functions, since nothing gives them a value.
- **Where tags sit.** Every tag is a block on a line of its own, and neither a tag nor its content is indented to show nesting; inside a list item, both are indented as far as the item's text. `layout.ts` finds a tag that shares its line in Markdoc's own AST, the only place that says a tag was read inside a paragraph, and measures indentation once for both `kb check` and `kb fmt`, so the check reports exactly what fmt fixes; only a block tag has `open`, the lines of its opening tag. A tag that shares its line with text leaves Markdoc unable to pair it, so that one error replaces Markdoc's pairing errors. Any other tag Markdoc cannot pair, an opening without its closing or the reverse, is reported once as a syntax error and leaves the tree, its content kept.
- **Showing a tag.** `componentOf` gives the component that shows a node, a tag's or a fence's, for the app and `toDocBlocks` alike. The view gets `data` (the attributes as the schema reads them, defaults included, and the content), `markdown`, which renders nodes the way the rest of the note is rendered, `theme`, for a view that draws its own colours, `documentUrl`, the URL of the widget document made from the HTML file an attribute names, `fileUrl`, the URL of a file in the note's folder that an attribute names, such as a widget's data (each URL changes only when its own file does), and `errorBox`, which the view returns in its place for content it cannot show, such as a diagram with a syntax error, with the line in the content that `errorBox` turns into the line in the note file, or the line in the file an attribute names. The view's stylesheet uses the app's tokens from `packages/app/src/tokens.css`, such as `--note-bg`, so a component takes both themes from the app. A component the app cannot show gives an error box in its place, and the rest of the note shows as usual: for attributes or content the schemas reject, or a file outside the note's folder, the box gives the error `kb check` reports about the tag there, with its file, line and column; for a view that throws, or one that could not be loaded, an error boundary around each component gives the error with the component's first line.
- **Formatting.** `format(text, model)` is kb fmt for one note: LF without a byte order mark, links by title or alias written with the slug (see Links), then the indentation `layout.ts` measures for the tags Markdoc could pair, a blank line around each top-level tag, and attributes in schema order through `editTagAttributes`, which rewrites the lines of one opening tag and keeps how it is laid out. A tag with an unknown attribute or a variable keeps its order, since kb check reports those. Every other line stays as it is, and a formatted note formats to itself.
- **In exported documents.** `toDocument(data, context)` returns `DocBlock`s, the blocks every exporter reads; `context.blocks` and `context.inline` turn Markdown content into blocks the way `toDocBlocks` turns the rest of the note, and `toDocBlocks` checks what a component returns against the `DocBlock` schema. A link to a note becomes a `note-link` with its slug and heading id, which an exporter turns into a URL on the public website, and a reference to a footnote becomes a `footnote` with the footnote's text, which the exporter numbers.

## Adding or changing a component

With the owner's approval, as for any code:

1. Make `components/<name>/` and its `component.ts` (see Components). `toDocument` decides how the component reads in an exported document, where nothing runs or responds to a click, as a callout becomes a `box` with its title and text. It returns only the blocks `DocBlock` has (`packages/core/src/document.ts`); content that none of them can hold needs a new block type there, with its schema.
2. Write the view, with a stylesheet of its own if it needs one: colours from the app's tokens and every font size times `--text-scale` (see Code rules), and a large library imported dynamically.
3. Write `guide.md` in English, in about 150 lines at most: when to use the component, when not to, and common mistakes.
4. Put two examples or more in `examples/`, each named for what it shows: a piece of a note body, such as `tip.md`, or, for one that uses files, a folder such as `slider/` with the piece as `index.md` and the files at their paths from the note's folder, such as `slider/widgets/packet-loss.html`. AI agents copy them from `kb catalog`, which shows each file after its piece. `npm test` checks that each, as a note with its files, passes `kb check` and gives valid `DocBlock`s, and `npm run test:e2e` puts them all in the notes whose tests check that everything in a note scales with the reader's text size, and that a new size keeps the reader's place.
5. Give each rule that `checkFiles` reports a case in `fixtures/check/` with its exact output, in a vault whose `components/<name>/component.ts` re-exports the component, as `fixtures/check/files/` does for the widget. Errors from the schemas need none, since `fixtures/check/components/` already tests how kb check words them.
6. Read `npx --no kb catalog <name>` as an author would, then open the examples with `npx --no kb serve` in both themes, at text sizes of 80% and 120%, and at 1280px and 390px wide.

To change a component, keep its guide, examples and `describe` texts true to it, since agents write notes from them, and run `npx --no kb check` over the whole knowledge base: every note that uses it must still pass. kb fmt writes attributes in the order `attributes` lists them, so reordering that schema rewrites the tag in every note that uses the component the next time the note is formatted.

## Widgets

A widget is an HTML file in a note's folder that runs in a document of its own, inside a frame with `sandbox="allow-scripts"` only, so its script has an opaque origin and cannot reach the app, its storage or the network. The file holds only the body's content; `widgetDocument` (`packages/app/node/widget.ts`) makes the page around it:

- the widget CSP in a meta tag (`WIDGET_CSP`): its own inline script and style, scripts and fonts from the same site (`'self'`, so no port or base path is written into it), pictures from `data:` and `blob:`, and no requests;
- `packages/app/src/tokens.css`, the app's fonts and colour tokens, with the font URLs under the base path, then `packages/app/widget/widget.css`, which styles plain controls like the app's own;
- `packages/app/widget/helper.js`, then a `<script src>` for each library from `vendor/`, then the file.

Its path, from the base, is `widgets/` and the vault path of the file, with each library after a `+` before `.html`, as in `widgets/notes/net/tcp/widgets/loss+d3.html` (`widgetPath` in `packages/app/src/widgets.ts`): names under `notes/` and names of libraries hold no `+`, so the path says both without a query, which a static website could not answer. `kb serve` makes the document at each request and sends the CSP as a header too, with `sandbox allow-scripts`, so a document opened on its own is still sandboxed; `kb site` writes one for every widget in a published note. A frame does not use `srcdoc`, because a `srcdoc` document takes the CSP of the page around it, and the app's pages allow no inline script.

The helper gives the widget's script `kb`, and talks with the view in messages of the shape `{ kb: 1, type, … }`, which the view takes only from its own frame's `contentWindow` and in the shapes it knows, and the helper only from `parent`:

- When the widget's script has run, the helper posts `ready`. The view then posts `data`, which the widget gets through `kb.onData`: the file `data` names, read by the view with `parseData` in core: a CSV file as objects keyed by the header row, every value as text, and a JSON file as `JSON.parse` reads it. A data file that cannot be read gives an error box in place of the widget, with the line of the problem that kb check reports too; for a JSON file `parseData` finds that place itself, because each browser words the error of `JSON.parse` its own way, and none gives the place of the commonest mistakes, such as a comma after the last item. The view posts the data again when the file changes, to the same document, so the widget keeps its state; a widget that reported an error starts over in a new document instead.
- After the data, the view posts `theme`, with the mode and the note's text size in pixels, which it measures with a `ResizeObserver` on a box `1em` wide beside the frame, so any cause of a new size reaches the widget. The helper sets `data-theme` and the font size on the document's root, so the tokens from `tokens.css`, the colour scheme and `rem` follow the page, and then runs the callbacks of `kb.onTheme`. The colour scheme must match the page's, or the browser paints the frame opaque.
- The helper posts `{ kb: 1, type: 'height', height }` once the widget has its first theme and the fonts have loaded, and after every change in size, measured with a `ResizeObserver` and a 50 ms timer, so the frame never shows the widget in another theme or font.
- Asked with `export`, the helper posts `export` with the picture from `kb.onExport`, an SVG element as text or a PNG data URL, or `null` when the widget has none. It switches to the light theme and runs the `kb.onTheme` callbacks first, and back after, all in one task, so the page never paints it.
- The helper posts `{ kb: 1, type: 'error', message, line? }` for an error, with the line in the widget file: the document's root carries `data-kb-line`, the line where the file starts. A file that cannot be read gives a document whose root carries `data-kb-error` instead, which the helper reports the same way. WebKit hides the details of every error that reaches the window of a document with an opaque origin, so the helper runs the callbacks a widget hands to listeners, timers, animation frames and resize observers inside a guard that reports the error first; an error thrown as the script first runs, or in a callback the helper does not guard, stays hidden there. The browser also fires an error event with no error when a resize observer's callback changes a size and the notifications left over wait for the next frame, which WebKit hides the same way; the helper ignores any that comes in the task where an observer's callback ran.

Messages to the document name any origin, since its origin is opaque; they still reach only the site's own documents, because the app page's policy (`default-src 'self'`, which covers `frame-src`) keeps a widget from taking its frame to another site. Until the first height, a loading box covers the frame at the height the tag declares; the frame stays shown under it, because Chromium skips the layout of a frame hidden with `display: none`, and the helper would then never measure. Chromium also holds back a cross-origin frame off the screen until it is scrolled near, so a widget cannot be ready before its note shows, as a diagram is; instead, `holdPlace` in `packages/app/src/router.ts` keeps the reader's place while the page settles, until the reader scrolls, presses a key or touches the page: `scrollToHash` holds the heading a link led to where it landed, and a new text size holds the point of the note at the top bar's edge, while a widget takes its new height a moment after the page.

## Links

Markdoc has no syntax for `[[...]]`, so `parseBody` turns each one in a text node into a `wikilink` node (`packages/core/src/links.ts`): a link arrives in one text node unless other syntax splits it, and inline code and code fences have no text nodes, so theirs stay plain text.

- **What Markdown took.** A `[[` that Markdown read as its own syntax is neither checked nor counted in backlinks, so `link/not-a-link` reports it with the cause, found from the nodes around it: emphasis or code in its text splits it, `]]` right before `(` or `[` makes a Markdown link whose text is `[x]`, a definition line `[x]: url` makes one of the `[x]` inside, and the text of a Markdown link cannot hold another link.
- **Where a link is written.** Markdown gives text without its escapes, so `findLinks` matches each node with the `[[...]]` in its lines, outside code spans, that reads the same once they are taken out. That gives `kb check` its column, and `kb fmt` the text as written, which it writes again with the slug in place of a title or alias, keeping the escapes and what readers see.
- **Which note.** `resolveLink` finds a note by slug, then by title or alias in any case and spacing, and a heading by the id its text makes (`headingId`, the rule for heading ids). The app, `toDocBlocks` and `kb check` each resolve against the note list they have, so a link to a draft shows only its text on the website, which kb check warns about in a published note (`link/to-draft`). `linkText` is what a link shows: the text after `|`, or the title for a link by slug and the name as written for any other, then `›` and the heading.
- **Backlinks.** `backlinks` lists the notes whose links reach a note, by `byTitle`. Reading every note's links needs no registry (`listLinkedNotes`), and the local server keeps each note's links until its text changes (`LinkCache`).

## Footnotes

Markdoc has no syntax for footnotes either, so core adds two markdown-it rules to the tokenizer Markdoc builds (`packages/core/src/footnotes.ts`). Markdoc keeps its markdown-it private in its types, so after an upgrade of Markdoc only the footnote tests tell whether the rules still apply.

- **What is a footnote.** A definition `[^label]: text` takes its line and comes before link reference definitions, so `[^a]: z` is a footnote and not a link from `[^a]` to `z`, and it ends the paragraph above it, so a sentence and the definition lines under it stay apart. Every `[^label]` in text is a reference, with a definition or without one, so `kb check` can report one without.
- **Labels.** Markdoc keeps no attributes of a node type it does not know, so each footnote token carries its label as a text child, which `takeLabels` moves to the `label` attribute of the `footnote` and `footnote-ref` nodes.
- **What readers see.** `footnotes` on the note lists each label that has a definition and a reference, by its first definition, in the order of its first reference, which is its number. A definition stays where it is written, so its links are found, checked and counted like the rest; the app shows it in the list after the note, shows a reference to no footnote as written, and gives each reference its own id for the link back.

## How the app reads notes

The app reads the same paths whether `kb serve` or the public website serves it:

- `api/notes.json`: every note's path, slug, topics and frontmatter, loaded once for the home page, the sidebar and finding a note by slug.
- `api/files/<vault path>`: a note's file, fetched and parsed only when the note is opened.
- `api/backlinks/<slug>.json`: the paths of the notes that link to the note, in the order the page lists them, loaded after the note's body and again on every batch of changes, since a change to any note can add or take away a link.
- `widgets/<vault path>…html` and `vendor/<name>.js`: widget documents and the libraries they load (see Widgets).

`kb serve` answers them from the disk and adds `api/events`, a server-sent event stream that reports the vault paths that changed, in batches (bursts are merged after 200 ms of quiet). An open page loads again only what a batch touched: whatever shows a file (the note, a picture, a widget) reads that file's revision with `useRevision`, which moves when the file or a folder above it is in a batch, because a moved or deleted folder comes as one path; the note list loads again on every batch, because any change can add, move or rename a note. A file that has not changed since the page opened has no `?v=` in its URL. Browsers allow only six connections to one server across all tabs, so one tab holds the stream under a Web Lock and passes each batch to the other tabs through a `BroadcastChannel`. `kb site` writes the same paths as static files; a site build (`import.meta.env.MODE === 'site'`) leaves the event stream out. Loading only frontmatter up front keeps the home page fast on a phone even with thousands of notes.

`kb site` writes into `_site/` by default:

- one `<slug>/index.html` per note: the built `index.html` with the note's title, its summary as the description and the CSP in a meta tag, so a shared link opens on that note;
- `404.html`, `api/notes.json`, each note's `api/backlinks/<slug>.json`, from published notes only, and the files of each note's folder under `api/files/`;
- a document under `widgets/` for every widget in a note, and every library in `vendor/`;
- no draft: drafts are filtered out once, before pages, the list and files are written.

The base path (`--base`) is set at build time, so moving the site to another address needs no code change. The workflow takes it from `actions/configure-pages`.

## Security

- **Local server**: listens on `127.0.0.1` only and checks `Host` on every request, which stops DNS rebinding. A request whose `Origin` is another site or `null` gets 403, and no response carries CORS headers, except files under `assets/fonts/`: those answer any origin with `Access-Control-Allow-Origin: *`, because documents with an opaque origin request fonts with `Origin: null`, and the same files are public on the website anyway. Only `GET` is served.
- **Paths**: the server reads only under `notes/` and `vendor/`, and rejects a path with an empty segment, a segment starting with `.`, or `/`, `\`, `:` or NUL inside a segment. Note files are sent with `Content-Security-Policy: sandbox`, so an HTML or SVG file opened directly cannot run script as the app.
- **App pages** have the CSP `default-src 'self'; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'` (`APP_CSP` in `packages/app/node/server.ts`): a header from the local server, a meta tag on the website because GitHub Pages cannot set headers. Inline styles are allowed for Mermaid, whose SVG holds a `<style>` element and `style` attributes; without them a diagram loses its colours. No inline script; `public/prefs.js` applies the reader's saved display preferences, the theme and the text size, before the first paint.
- **Widget documents** have their own CSP and run in a sandbox (see Widgets).
- **The website** cannot sandbox note files the same way. That is acceptable because every file comes from this repository, and the site has no cookies or secrets.

## Code rules

- Imports inside packages name the `.ts` extension, or Node cannot resolve them.
- TypeScript stays erasable-only (no `enum`, `namespace` or parameter properties), because Node runs it through type stripping.
- `packages/core` has no Node types and never imports `node:*` or `fs`. Paths inside core are vault-relative with `/`, and `NodeVault` is the only place that converts them to and from OS paths. A vault returns a file's text as stored; `parse` and `summarize` make it LF without a byte order mark themselves, so the CLI, the server and the browser get the same lines and columns.
- Nothing outside core imports Markdoc; other code receives `KbNode`, never the Markdoc AST.
- Import Markdoc as a default import (`Markdoc.parse`): it is CommonJS, so named imports fail in Node.
- Markdoc gives 0-based lines and no columns; core takes columns from the source line.
- The CLI never imports a `.tsx` file: Node cannot run JSX. That is why a component's `render` imports its view lazily, and why `components/` is a TypeScript project of its own, with the DOM and JSX its views need, instead of part of the CLI's.
- Every component defines `toDocument`, and exporters read only `DocBlock`s, so a new file format needs no change to any component.
- Component folder names use only lowercase `a-z`, digits and `-`, like names under `notes/`. A component's `summary`, `describe` texts and `guide.md` are English, because AI agents read the catalog.
- Every page loads the build's entry chunk, and the build warns when it passes 700 kB (`packages/app/vite.config.ts`). A library that only some notes need is imported dynamically by the view that uses it, as Mermaid is, so it loads only for a note that uses it.
- Fonts live in `packages/app/public/assets/fonts/` with unhashed names, because the server's font exemption matches that path, and `tokens.css` names them from the root, `url("/assets/fonts/…")`, which Vite and `widgetDocument` each move under the base path.
- Every `:hover` style, in the app, a component or `widget.css`, sits inside `@media (hover: hover)`, because a touch screen keeps `:hover` on whatever was tapped last; on a touch screen the `:active` styles answer a tap. An end-to-end test reads every stylesheet for one outside it.
- Every font size in the note column is a size times `--text-scale`, or an em of one, never a fixed `px`: that one variable sizes all of a note's text, including every component in it, and the reader's text size (`data-text-size`) sets it. The sidebar, the top bar and the contents never use it. A drawing scales as a whole instead: a Mermaid diagram's labels are drawn at 16px, and it shows at its size times `--text-scale`, or smaller to fit its frame, down to 75% of that, so it fits its frame again whenever the scale changes. A widget's document takes the note's text size as its own root size, so a widget sized in `rem` scales too.
- A display preference that CSS reads, such as the theme or the text size, is a `data-*` attribute on `<html>`: `public/prefs.js` sets the saved value before the first paint, and `useRootPref` changes it and `localStorage` (`kb-<name>`) together, for every component that reads it. Adding one means a line in `prefs.js`, a `useRootPref` call, and the CSS that reads the attribute.
- Dependencies are pinned exactly (`.npmrc` has `save-exact`), and Node is pinned by `.node-version`, so every machine and the workflow run the same Node and ICU.
- npm scripts are plain Node, never shell-specific commands.
- Error messages and AI-facing docs are English; UI text, `README.md` and `docs/manual.md` are Thai.
- kb check reports two kinds of issue, made by `error` and `warning` in core's `issue.ts`: an error for what is certainly wrong, and a warning for what an author may have meant but the owner should know about, such as a link to a draft. Warnings never fail the check, so they never stop the workflow from publishing the website.
- An error's message says what is wrong and what is expected, and ends with a did-you-mean when a name is close. Its last line, when there is one, says how to fix it or where to look, such as `Fix: npx --no kb fmt <path>` for what kb fmt fixes, `See: npx --no kb catalog <name>` for tags and attributes and `See: docs/writing.md#<section>` for the rules of the note format; `fixWithFmt`, `seeCatalog` and `seeGuide` in core's `issue.ts` write those.
- Comments explain why the code is the way it is, never its history. Code holds no to-do markers; unfinished work is tracked outside the repository. Docs describe current behavior in the present tense.
- The repository is public: no secrets and no personal information anywhere.

## Across operating systems

- Names under `notes/` are lowercase, because macOS and Windows ignore case and git does not.
- No symlinks.
- `.gitattributes` sets `* text=auto eol=lf` and `.editorconfig` sets UTF-8 and LF. Core strips a BOM and turns CRLF into LF when it reads, and the tools write UTF-8 with LF.
- On Windows, use the native shell (PowerShell 7 or Windows Terminal). With WSL, keep the repository and run everything on the same side.
- The `NodeVault` tests convert paths with `path.win32`, since the system has not been run on Windows.

## Tests

```bash
npm run typecheck
npm test
npm run test:e2e
```

- `npm run typecheck` runs `tsc` once per TypeScript project (core, app's Node side, app's browser side, components, e2e, cli), each extending `tsconfig.base.json`.
- `npm test` runs Vitest over `packages/*/test/`. Core and CLI are tested against `fixtures/`, each case with its exact expected output, because error text is the interface AI agents read. To add a case, add a folder with `notes/` and `expected.txt` under `fixtures/check/`; the test runs every folder there. `fixtures/check/components/` has components of its own for the tag checks and the exact `kb catalog` output.
- `npm test` also checks every component in `components/`: it has a `guide.md` and two examples or more, and each example, as a note of its own with its files, passes the check and gives valid `DocBlock`s.
- Core tests `format` on text in and text out, and that its output formats to itself and passes the check.
- Integration tests cover the server's Host and Origin checks (with the font exemption), its path checks, `NodeVault` with `path.win32`, `kb fmt` on a temporary vault, and `kb site`.
- `npm run test:e2e` runs Playwright smoke tests on Chromium and WebKit, against the local server and against the built site under a base path (`e2e/pages-server.ts` serves it the way GitHub Pages does, with `Access-Control-Allow-Origin: *` on every file, which a widget's fonts need). It needs the browsers once: `npx --no playwright install chromium webkit`. The notes that `e2e/app.spec.ts` reads at other text sizes hold every example of every component, so a new component is tested there with no change to the tests.
- Fixtures with CRLF or a BOM go under `fixtures/check/crlf-bom/`, which `.gitattributes` stores byte for byte.
- No tests for styling, UI copy, library internals or private functions. The one exception is a regression test for a bug that shows only on a device the tests cannot drive, such as Safari on iOS: it checks the property behind the bug, never a value of the design.

## After a change

Run `npm run typecheck`, `npm test` and `npx --no kb check`, and `npm run test:e2e` when the app changed. Tell the owner which files you changed, and keep code changes apart from note changes so they can be committed separately. Do not commit.
