import init, { TypstCompilerBuilder, type TypstCompiler } from '@myriaddreamin/typst-ts-web-compiler';
import wasm from '@myriaddreamin/typst-ts-web-compiler/wasm?url';
import bold from './fonts/BaiJamjuree-Bold.ttf?url';
import italic from './fonts/BaiJamjuree-Italic.ttf?url';
import regular from './fonts/BaiJamjuree-Regular.ttf?url';
import semiBold from './fonts/BaiJamjuree-SemiBold.ttf?url';

// Code is set in the same file as on the page.
const FONTS = [regular, italic, semiBold, bold, `${import.meta.env.BASE_URL}assets/fonts/JetBrainsMono-Regular.ttf`];

const MAIN = '/main.typ';
/** The compiler's own numbers for what to make and for how much to say about a mistake. */
const PDF = 1;
const DIAGNOSTICS = 2;

let loading: Promise<TypstCompiler> | undefined;

/** Typst with its fonts, about 11 MB, so it loads on first use; a load that failed is tried again. */
function load(): Promise<TypstCompiler> {
  if (loading === undefined) {
    loading = start();
    loading.catch(() => (loading = undefined));
  }
  return loading;
}

async function start(): Promise<TypstCompiler> {
  const [program, ...fonts] = await Promise.all([wasm, ...FONTS].map(bytes));
  await init({ module_or_path: program });
  const builder = createBuilder();
  for (const font of fonts) await builder.add_raw_font(new Uint8Array(font));
  return builder.build();
}

/**
 * A builder of compilers that read only the files each compile gives them. The builder makes the functions that would
 * read any other file out of strings, which the app's policy forbids, so one that refuses stands in for them; it makes
 * them while it is created, so nothing else ever meets the stand-in.
 */
function createBuilder(): TypstCompilerBuilder {
  const { Function } = globalThis;
  const refuse = () => {
    throw new Error('The compiler reads only the files it is given.');
  };
  globalThis.Function = function () {
    return refuse;
  } as unknown as FunctionConstructor;
  try {
    return new TypstCompilerBuilder();
  } finally {
    globalThis.Function = Function;
  }
}

async function bytes(url: string): Promise<ArrayBuffer> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${response.status} ${response.statusText} for ${url}`);
  return response.arrayBuffer();
}

/** The PDF of a Typst source, which reads `files` by their absolute paths. The same input gives the same bytes in every browser. */
export async function compile(source: string, files: Map<string, Uint8Array>): Promise<Uint8Array<ArrayBuffer>> {
  const compiler = await load();
  compiler.reset_shadow();
  compiler.add_source(MAIN, source);
  for (const [path, content] of files) compiler.map_shadow(path, content);
  const world = compiler.snapshot(undefined, MAIN, undefined);
  try {
    const { result, diagnostics } = world.get_artifact(PDF, DIAGNOSTICS) as { result?: Uint8Array<ArrayBuffer>; diagnostics?: string[] };
    if (result === undefined) throw new Error(`Typst could not make the PDF:\n${diagnostics?.join('\n')}`);
    return result;
  } finally {
    world.free();
  }
}
