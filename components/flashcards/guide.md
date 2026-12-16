## When to use

- Facts worth remembering from a section: a term and what it means, an abbreviation, a command, a number. Put the cards after the text that teaches them, usually under a heading such as "ทบทวน".
- A question with one short answer that the reader should recall rather than pick from options.

## When not to use

- For an answer the reader picks from options, or one that needs checking: use `{% quiz %}`.
- For an explanation. A card holds a line or two of text, and the reasoning belongs in the note itself.

## Writing it

- Every card is a `{% card %}` inside `{% flashcards %}`: its front first, then a `{% back %}` with the answer. Nothing else goes in `{% flashcards %}`, and nothing goes after the `{% back %}`.
- Each side is one paragraph of text, which may have emphasis and inline code. A card is ruled for lines of text, so a side holds no list, code block or second paragraph, and the whole card turns at a tap, so it holds no link, picture or footnote: those belong in the note's text.
- Write the front so it asks for one thing: "SYN ย่อมาจากอะไร", not "SYN". The back answers it, in a phrase or a sentence.
- The reader sees the front of one card at a time, turns it with a tap, and moves between cards. Keep a set to about ten cards; a longer one belongs in parts, each after the section it reviews.
- Search finds a note by the front of its cards but never by a back, since a back gives the answer away, so anything the reader should be able to look up belongs in the note's text.
- Leave `id` out of a new card: `npx --no kb fmt` writes one. Keep the id of a card you edit, however much its words change, and never copy an id from an example or another card.

## On paper

The cards become a table with the front and the back of each card side by side, so write each front to read on its own there: no "turn the card" or "the card before".

## Common mistakes

- A card without `{% back %}`, or text after its `{% back %}`.
- A side with two paragraphs or a list: join them into one paragraph, or move the detail into the note.
- A `[[...]]` link or a footnote on a card: link from the text before the cards instead.
- A paragraph or a list written straight inside `{% flashcards %}`, outside a `{% card %}`.
- A front that only names a topic, such as "TCP", so the reader cannot tell what the back answers.
