// The look of an exported note. The document, the reader's options and the pictures come as files, so the text of a
// note is only ever data here, never Typst.
#let doc = json("/doc.json")
#let opt = json("/options.json")

#let ink = rgb("#1F1E24")
#let ink-2 = rgb("#5C5766")
#let rule = 0.5pt + rgb("#DDD6C8")
#let blue = rgb("#2950B0")
#let marker = rgb("#FFE9A3")
#let tones = (
  note: (paper: rgb("#E8EEFA"), ink: blue),
  tip: (paper: rgb("#EAF4E3"), ink: rgb("#2F6B1F")),
  warning: (paper: rgb("#FCEADF"), ink: rgb("#A4401A")),
)

// Every size but those of the header and footer is given for text of 11pt and follows the size the reader chose.
#let base = opt.size * 1pt
#let sized(points) = base * points / 11
#let margin = (narrow: 14mm, normal: 20mm, wide: 27mm).at(opt.margin)

// Lines of text this far apart, in em. Thai marks need the room above the letters, so each line holds its own. The
// middle of a line is that of its capitals and digits, which are 0.7em tall, so text sits in the middle of what holds it.
#let lines(height) = (top-edge: (height / 2 + 0.35) * 1em, bottom-edge: (0.35 - height / 2) * 1em)
#let body-line = 1.7

#set document(title: doc.title, date: none)
#set text(font: "Bai Jamjuree", size: base, fill: ink, lang: "th", ..lines(body-line))
#set par(leading: 0pt, spacing: 1.1em)
#set super(typographic: false, size: 0.7em)

// A word too long for the narrowest page, such as a URL.
#let long-word = regex("[!-~]{40,}")
// Stands between the parts of a word that may break there.
#let seam = box(width: 0pt)

// Code shows as it is typed, so no two characters join into one.
#show raw: set text(font: ("JetBrains Mono", "Bai Jamjuree"), ligatures: false, features: (calt: 0))
#set raw(theme: none)
// Typst marks each piece of code apart, such as the Thai in it, which is of another font, and the parts of a broken word.
// A mark lies over the piece before it, so each reaches out to the right, and only that of the first letter to the left.
#show raw.where(block: false): it => {
  let paint = rgb("#F3EFE6")
  let end = 0.4em + paint
  // As tall as the letters of the font for code, in Thai too.
  let mark = highlight.with(fill: paint, extent: 0pt, top-edge: 1.02em, bottom-edge: -0.3em)
  let code = it.lines.map(line => line.text).join(" ", default: "")
  let first = code.clusters().first(default: "")
  context {
    // Typst makes code 0.8 of the text around it. Its line is as tall as that text's, so that a line of only code sits
    // where a line of text would.
    set text(size: 1.05em, top-edge: text.top-edge / (0.8 * 1.05), bottom-edge: text.bottom-edge / (0.8 * 1.05))
    mark(stroke: (left: end, right: end), radius: 2pt, first)
    mark(stroke: (right: end), radius: (right: 2pt), code.slice(first.len()))
  }
}
#show raw.where(block: true): it => block(
  width: 100%, fill: rgb("#F6F3EC"), stroke: rule, radius: 5pt, inset: (x: 12pt, y: 8pt),
  text(size: sized(9), ..lines(1.6), it),
)

#show heading: set block(sticky: true, above: 1.2em, below: 0.5em)
#show heading: set text(size: base, weight: 600, ..lines(1.35))
#show heading.where(level: 1): set text(size: sized(25), weight: 700, ..lines(1.25))
#show heading.where(level: 2): set text(size: sized(17), weight: 700)
#show heading.where(level: 2): set block(above: 1.4em)
#show heading.where(level: 2): it => block(highlight(fill: marker, extent: 0.15em, top-edge: 0.45em, bottom-edge: -0.2em, it.body))
#show heading.where(level: 3): set text(size: sized(14), fill: blue)

#set list(marker: ([•], [–]), spacing: 0.35em, indent: 0.3em, body-indent: 0.6em)
#set enum(spacing: 0.35em, indent: 0.3em, body-indent: 0.6em)

#set footnote.entry(separator: line(length: 30%, stroke: rule), clearance: 0.8em, gap: 0.4em, indent: 0pt)
#show footnote: set text(fill: blue, weight: 600)
#show footnote.entry: it => {
  set text(size: sized(9), ..lines(1.5))
  let number = counter(footnote).at(it.note.location()).first()
  grid(columns: (2em, 1fr), text(fill: ink-2, weight: 600)[#number.], it.note.body)
}

#let headed = opt.title or opt.source

// Text on one line, cut short where the room for it ends.
#let shortened(it, room) = {
  if measure(it).width <= room { return it }
  let letters = it.clusters()
  while letters.len() > 0 and measure(letters.join() + "…").width > room { let _ = letters.pop() }
  letters.join() + "…"
}

// The header and footer keep their size, and so their distance from the edges of the paper, whatever the text's.
#set page(
  paper: opt.paper,
  flipped: opt.direction == "landscape",
  margin: (rest: margin, bottom: margin + 3mm),
  header-ascent: 22%,
  footer-descent: 40%,
  header: if headed {
    set text(size: 8pt, fill: ink-2, ..lines(1.4))
    // On one line, since a second would come near the edge of the paper. The title gives way first, as the first page
    // has it whole, but keeps a part of the line that tells the note.
    layout(page => {
      let gap = 16pt
      let title = if opt.title { doc.title } else { "" }
      let source = if opt.source { opt.url.replace(regex("^https?://"), "") } else { "" }
      let source = shortened(source, calc.max(0.7 * page.width, page.width - gap - measure(title).width))
      shortened(title, page.width - gap - measure(source).width)
      h(1fr)
      link(opt.url, source)
    })
    v(0.6em, weak: true)
    line(length: 100%, stroke: rule)
  },
  footer: if opt.date or opt.pages {
    set text(size: 8pt, fill: ink-2, ..lines(1.4))
    grid(
      columns: (1fr, auto),
      if opt.date [ส่งออกเมื่อ #opt.exported],
      if opt.pages { context counter(page).display("1 / 1", both: true) },
    )
  },
)

#let inline(items) = for it in items {
  if it.type == "text" { it.text }
  else if it.type == "strong" { strong(inline(it.children)) }
  else if it.type == "em" { emph(inline(it.children)) }
  else if it.type == "strike" { strike(inline(it.children)) }
  else if it.type == "code" { raw(it.text) }
  else if it.type == "link" {
    let body = inline(it.children)
    if it.url == none { body } else { link(it.url, text(fill: blue, underline(stroke: 0.5pt, offset: 0.2em, body))) }
  }
  else if it.type == "footnote" {
    if "children" in it [#footnote(inline(it.children))#label(it.label)] else { footnote(label(it.label)) }
  }
  else if it.type == "break" { linebreak() }
}

// A block that moves to the next page whole, unless it is taller than a page.
#let together(..look, body) = layout(page => {
  let whole = block(width: 100%, ..look, body)
  block(width: 100%, ..look, breakable: measure(whole, width: page.width).height > page.height, body)
})

#let kicker(body) = block(sticky: true, below: 0.5em, text(size: sized(8), weight: 600, fill: ink-2, body))

// An answer to a question, with its mark in the middle of its first line.
#let option(mark, body) = block(above: 0.35em, grid(columns: (1.6em, 1fr), block(height: body-line * 1em, align(horizon, mark)), body))

// A word that Typst breaks nowhere but after a hyphen or a slash, such as the name of a setting.
#let word = regex("[!-~]+")
#let words(items) = items.map(it => {
  if it.type == "text" { it.text.matches(word).map(found => strong(found.text)) }
  else if it.type == "code" { it.text.matches(word).map(found => raw(found.text)) }
  else if it.type != "footnote" { words(it.at("children", default: ())) }
}).flatten()

// What a cell of a table holds. A word wider than the cell breaks after its punctuation, and where that is not enough,
// after any letter.
#let fitted(items) = layout(room => {
  let wide(it) = measure(it).width > room.width
  if not words(items).any(wide) { return inline(items) }
  show word: it => context if wide(it) {
    let parts = it.text.matches(regex("[A-Za-z0-9]+[^A-Za-z0-9]*|[^A-Za-z0-9]+")).map(part => part.text)
    parts.map(part => if wide(part) { part.clusters() } else { part }).flatten().join(seam)
  } else { it }
  inline(items)
})

#let small-table(..args) = {
  set text(size: sized(10))
  show table.cell.where(y: 0): set text(fill: ink-2, weight: 600)
  table(stroke: (rest: none, bottom: rule), inset: (x: 0.6em, y: 0.4em), ..args)
}

#let noted(items) = items.any(it => it.type == "footnote" or noted(it.at("children", default: ())))

// As wide as the page, with the room left over shared out by what each column holds, as browsers do.
#let data-table(head, rows, align) = together(layout(page => {
  let count = calc.max(head.len(), ..rows.map(row => row.len()))
  let rows = (head, ..rows).map(row => row + ((),) * (count - row.len()))
  let made(columns, cell) = small-table(
    columns: columns,
    align: align.map(side => (left: left, center: center, right: right).at(if side == none { "left" } else { side })) + (left,) * (count - align.len()),
    // The head shows again on each page the table goes on to, unless that would number its footnotes again.
    table.header(repeat: not head.any(noted), ..rows.first().map(cell)),
    ..rows.slice(1).map(row => row.map(cell)).flatten(),
  )
  let natural = (auto,) * count
  if measure(made(natural, inline)).width > page.width { return made(natural, fitted) }
  made(range(count).map(i => measure(small-table(columns: 1, ..rows.map(row => inline(row.at(i))))).width / 1pt * 1fr), inline)
}))

// A picture is as large beside the text as on the page, and shrinks to fit the paper, below a heading. A drawing sits
// in a frame.
#let picture(it) = {
  let inset = if it.drawn { 12pt } else { 0pt }
  layout(page => {
    let em = calc.min(base, (page.width - 2 * inset) / it.width, (page.height - 2 * inset - 4 * base) / it.height)
    // From its bytes, since the name of a file can be wrong about what is in it.
    let shown = image(read("/files/" + it.file, encoding: none), width: it.width * em, height: it.height * em, alt: it.alt)
    if it.drawn { align(center, block(stroke: rule, radius: 5pt, inset: inset, breakable: false, shown)) } else { shown }
  })
}

#let blocks(items) = for b in items {
  if b.type == "heading" { heading(level: b.level, inline(b.text)) }
  else if b.type == "paragraph" { par(inline(b.text)) }
  else if b.type == "list" {
    let items = b.items.map(item => {
      show selector.or(list, enum): set block(above: 0.35em)
      blocks(item)
    })
    if b.ordered { enum(..items) } else { list(..items) }
  }
  else if b.type == "table" { data-table(b.head, b.rows, b.align) }
  else if b.type == "code" { raw(b.text, block: true) }
  else if b.type == "image" { picture(b) }
  else if b.type == "quote" {
    block(stroke: (left: 1.5pt + rule.paint), inset: (left: 1em), {
      set text(fill: ink-2)
      set par(spacing: 0.6em)
      blocks(b.blocks)
    })
  }
  else if b.type == "box" {
    let tone = tones.at(b.tone)
    together(fill: tone.paper, radius: (rest: 2.4pt, top-right: 8pt), inset: (x: 13pt, y: 9pt), {
      set par(spacing: 0.4em)
      if "title" in b { block(sticky: true, text(weight: 700, fill: tone.ink, inline(b.title))) }
      blocks(b.blocks)
    })
  }
  else if b.type == "choices" {
    kicker(b.label)
    for q in b.questions {
      together(grid(columns: (2em, 1fr), text(weight: 700)[#q.number.], {
        set par(spacing: 0.4em)
        text(weight: 700, blocks(q.prompt))
        if q.several { par(text(size: sized(9), fill: ink-2)[เลือกทุกข้อที่ถูก]) }
        for items in q.options {
          // The mark is empty: a square when more than one is right.
          let mark = block(width: 0.75em, height: 0.75em, stroke: 0.6pt + ink-2, radius: if q.several { 1pt } else { 50% })
          option(mark, blocks(items))
        }
      }))
    }
  }
  else if b.type == "cards" {
    kicker(b.label)
    together(small-table(
      columns: (40%, 1fr),
      table.header([ด้านหน้า], [ด้านหลัง]),
      ..b.cards.map(card => (fitted(card.front), fitted(card.back))).flatten(),
    ))
  }
  else if b.type == "rule" { block(above: 2em, below: 2em, line(length: 100%, stroke: (paint: rule.paint, thickness: 1pt, dash: "dashed"))) }
}

// Room under the header, which a block's own space above leaves out at the top of a page. With no header, the capitals
// of the title start at the margin: its line, 1.25 tall, has 0.275em above them.
#v(if headed { sized(8) } else { -0.275 * sized(25) })
#heading(level: 1, doc.title)
#if doc.summary != "" { block(above: 0.6em, text(size: sized(13), fill: ink-2, doc.summary)) }
#if doc.tags.len() > 0 { block(above: 0.8em, text(size: sized(8), fill: ink-2, doc.tags.map(tag => "#" + tag).join("  "))) }

#{
  // A long word breaks after every few letters, as a box between them lets it. Fewer would make the PDF large, since
  // each part of a link is a link of its own.
  show long-word: it => it.text.matches(regex(".{1,8}")).map(part => part.text).join(seam)
  blocks(doc.blocks)

  if doc.answers.len() > 0 {
    pagebreak(weak: true)
    heading(level: 2)[เฉลย]
    for answer in doc.answers {
      together(grid(columns: (2em, 1fr), text(weight: 700)[#answer.number.], {
        set par(spacing: 0.4em)
        for items in answer.right {
          let check = curve(stroke: 1pt + tones.tip.ink, curve.move((0em, 0.35em)), curve.line((0.25em, 0.6em)), curve.line((0.7em, 0.05em)))
          option(check, blocks(items))
        }
        blocks(answer.explain)
      }))
    }
  }
}
