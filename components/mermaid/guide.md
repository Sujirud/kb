## When to use

- A process with steps and branches (`flowchart`), messages between parties in order (`sequenceDiagram`), states and their transitions (`stateDiagram-v2`), or how parts relate (`classDiagram`, `erDiagram`).
- Put a sentence before the diagram that says what to notice in it.

## When not to use

- For something a short list or table says as well. A diagram earns its place by showing order, branches or links.
- For data to compare as numbers: use a table.

## How it is shown

- Labels are drawn in the page's font and colours, in light and dark, so set no colours, themes or `%%{init}%%` options.
- A diagram shrinks to fit the column, but only until its labels reach 75% of their size; a wider one scrolls sideways. On a phone that leaves about 320px, so a flowchart of more than three or four boxes side by side reads better top to bottom (`flowchart TD`).
- Thai labels work as they are. Put a label with spaces or punctuation in quotes, such as `A["รอ 1 วินาที"]`, and write a quote inside it as `#quot;`.
- Labels are text. An icon such as `fa:fa-car` does not show, and a formula between `$$` shows on the page but prints as it is written.

## Common mistakes

- A syntax error. `npx --no kb check` does not check Mermaid syntax; the app shows the error at the diagram, with its line in the note, so open the note to see it drawn.
- Writing it as a tag, `{% mermaid %}`. A diagram is a code fence: ` ```mermaid `.
- A subgraph named in Thai without an id, such as `subgraph ฝั่งผู้ส่ง`, which is a syntax error. Give it an id and the name in quotes: `subgraph sender["ฝั่งผู้ส่ง"]`.
- A long sentence as a label. Keep labels to a few words, and explain in the text around the diagram.
