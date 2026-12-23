import { defineComponent, idSchema, isTag, nodesSchema, someNode, strayParts, straySchema, z, type KbNode, type Range } from '@kb/core';

/** What readers call it. */
export const LABEL = 'แบบทดสอบ';

/** An answer to choose, from an item of the question's list; `correct` when it starts with [x]. */
export interface Option {
  correct: boolean;
  content: KbNode[];
}

export interface Question {
  /** Missing only until kb fmt writes it, which kb check asks for. */
  id?: string;
  /** The question itself: what comes before its list of options. */
  prompt: KbNode[];
  options: Option[];
  explain?: KbNode[];
}

const MARK = /^\[([ xX])\](?:[ \t]+|$)/;

/** The [ ] or [x] at the start of a list item, as written, if it has one. */
function markOf(item: KbNode): RegExpExecArray | null {
  // A loose list item holds its text in a paragraph.
  const holder = item.children[0]?.type === 'paragraph' ? item.children[0] : item;
  const first = holder.children[0];
  return first?.type === 'text' ? MARK.exec(String(first.attributes.content)) : null;
}

/** An item of the list of options, without its mark; one without a mark has no `correct`, which the schema rejects. */
function readOption(item: KbNode): { correct?: boolean; content: KbNode[]; loc: Range } {
  const mark = markOf(item);
  if (mark === null) return { content: item.children, loc: item.loc };
  const holder = item.children[0]?.type === 'paragraph' ? item.children[0] : item;
  const [first, ...rest] = holder.children;
  const after = String(first.attributes.content).slice(mark[0].length);
  const inline = [...(after === '' ? [] : [{ ...first, attributes: { ...first.attributes, content: after } }]), ...rest];
  const content = holder === item ? inline : [{ ...holder, children: inline }, ...item.children.slice(1)];
  return { correct: mark[1] !== ' ', content, loc: item.loc };
}

/**
 * A question: the text before the last list whose items start with [ ] or [x], that list as its options, and its
 * explain. Anything else in it is `stray`, which the schema rejects where it is written.
 */
function readQuestion(question: KbNode) {
  const explains = question.children.filter((node) => isTag(node, 'explain'));
  const rest = question.children.filter((node) => !isTag(node, 'explain'));
  const at = rest.findLastIndex((node) => node.type === 'list' && node.children.some((item) => markOf(item) !== null));
  const { id } = question.attributes;
  return {
    id: typeof id === 'string' ? id : undefined,
    prompt: at === -1 ? rest : rest.slice(0, at),
    options: at === -1 ? [] : rest[at].children.map(readOption),
    explain: explains[0]?.children,
    loc: question.loc,
    stray: strayParts([...(at === -1 ? [] : rest.slice(at + 1)), ...explains.slice(1)]),
  };
}

// An option is what the reader taps to answer, so a link in it could not be reached on its own. A heading would be
// listed in the contents, and a footnote numbered, where the reader may not see it yet, as a quiz shows its questions
// and explanations one at a time.
const isLink = (node: KbNode) => node.type === 'link' || node.type === 'wikilink';
const isHeadingOrFootnote = (node: KbNode) => node.type === 'heading' || node.type === 'footnote-ref';
const noHeadingOrFootnote = (nodes: KbNode[]) => !someNode(nodes, isHeadingOrFootnote);
const NO_HEADING_OR_FOOTNOTE = 'a {% quiz %} holds no heading or footnote, as readers see its questions and explanations one at a time: put them in the text before the quiz';

const optionSchema = z.object({
  correct: z.boolean({ error: 'every option starts with [ ] or [x], as in "- [x] the right answer"' }),
  content: nodesSchema
    .min(1, 'every option has its text after the [ ] or [x]')
    .refine((content) => !someNode(content, isLink), 'an option holds no link, as the whole option is what the reader taps to answer')
    .refine(noHeadingOrFootnote, NO_HEADING_OR_FOOTNOTE),
});

const questionSchema = z
  .object({
    stray: straySchema('a {% question %} holds the question, then its list of options, then one {% explain %} at most'),
    id: z.string().optional(),
    prompt: nodesSchema.min(1, 'each {% question %} starts with the question, before its options').refine(noHeadingOrFootnote, NO_HEADING_OR_FOOTNOTE),
    options: z
      .array(optionSchema)
      .min(2, 'each {% question %} needs two options or more, as a list whose items start with [ ] or [x]')
      .refine((options) => options.some((option) => option.correct), 'each {% question %} needs at least one option marked [x], a right answer'),
    explain: nodesSchema
      .min(1, 'each {% explain %} says why the right answer is right; leave it out when there is nothing to say')
      .refine(noHeadingOrFootnote, NO_HEADING_OR_FOOTNOTE)
      .optional(),
  })
  .transform(({ stray, ...question }): Question => question);

export default defineComponent({
  name: 'quiz',
  category: 'review',
  summary: 'Multiple-choice review questions, placed at the end of a section; readers answer one question at a time.',
  attributes: z.object({}),
  childTags: {
    question: z.object({ id: idSchema }),
    explain: z.object({}),
  },
  children: {
    extract: (quiz) => ({
      questions: quiz.children.filter((node) => isTag(node, 'question')).map(readQuestion),
      stray: strayParts(quiz.children.filter((node) => !isTag(node, 'question'))),
    }),
    schema: z
      .object({
        stray: straySchema('everything in a {% quiz %} goes inside a {% question %}'),
        questions: z.array(questionSchema).min(1, 'it needs at least one {% question %}'),
      })
      .transform(({ questions }) => questions),
  },
  toDocument: ({ children }, context) => [
    context.choices(
      LABEL,
      children.map((question) => ({
        prompt: context.blocks(question.prompt),
        options: question.options.map((option) => ({ correct: option.correct, blocks: context.blocks(option.content) })),
        explain: context.blocks(question.explain ?? []),
      })),
    ),
  ],
  // Search finds a quiz by its questions and options, without the marks of the right ones, and never by its
  // explanations, which give the answers away.
  searchText: (questions) => questions.flatMap((question) => [question.prompt, ...question.options.map((option) => option.content)]),
  omittable: { label: LABEL, answers: true },
  render: () => import('./Quiz.tsx'),
});
