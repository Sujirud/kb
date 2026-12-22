## When to use

- A few questions at the end of a section, so the reader can check what they just read. Put the quiz after the text it asks about, usually under a heading such as "ทบทวน".
- Questions with a clear right answer among two to five options.

## When not to use

- For an answer the reader writes in their own words: a quiz only checks options they choose.
- For a question whose answer the note does not teach. Each question checks something the note says.

## Writing it

- Every question is a `{% question %}` inside `{% quiz %}`: the question itself first, then a list of options, then, if it helps, an `{% explain %}`. Nothing else goes in a quiz.
- Each option is a list item that starts with `[ ]`, or `[x]` for a right answer. Readers see the options in the order written, so do not always put the right one in the same place.
- With one `[x]`, the reader answers with one tap and sees the answer at once. With two or more, the reader ticks every option they think is right and then checks, and the page says "เลือกทุกข้อที่ถูก" under the question. An answer counts as right only when it ticks every right option and no other.
- `{% explain %}` says why the right answer is right, in a sentence or two. Readers see it after they answer, right or wrong, so it can also say why a tempting wrong option is wrong. Search never finds a note by it, since it gives the answer away, so anything the reader should be able to look up belongs in the note's text.
- The reader sees one question at a time and moves between them, and at the end sees how many were right. Keep a quiz to about five questions; a longer one belongs in parts, each after the section it asks about.
- A question may have emphasis, inline code and `[[...]]` links, and may hold a code block or a picture before its options. An option has emphasis and inline code but no link, since the whole option is what the reader taps to answer.
- A quiz holds no heading or footnote, since readers see its questions and explanations one at a time: put them in the text before the quiz.
- Leave `id` out of a new question: `npx --no kb fmt` writes one. Keep the id of a question you edit, however much its words change, and never copy an id from an example or another question.

## On paper

The questions stay where the quiz is, all of them one after another, each with its options and nothing that tells the right ones. They are numbered through the whole note, and the right options and the `{% explain %}` of each come under its number at the end, where the reader may also leave them out.

- Write each question to read on its own: nothing responds to a tap, so no "tap", "the next question" or "the one above".
- Write each `{% explain %}` to read beside the right options alone, pages away from the question: name what it explains, not "the first option" or "this one".
- Refer to no question by number, since the numbers change with the parts of the note the reader includes.

## Common mistakes

- An option without `[ ]` or `[x]`, or a list of options with no `[x]` at all.
- Text after the list of options that is not inside `{% explain %}`, two `{% explain %}` in one question, or an empty one.
- A link in an option, or a heading or footnote anywhere in a quiz.
- A question, a paragraph or a list written straight inside `{% quiz %}`, outside a `{% question %}`.
- A question with only one option.
- Options that give the answer away: one much longer or more exact than the rest, or "all of the above".
