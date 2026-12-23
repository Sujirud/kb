import init, { TypstCompilerBuilder, type TypstCompiler, type TypstCompileWorld } from '@myriaddreamin/typst-ts-web-compiler';
import wasmSize from '@myriaddreamin/typst-ts-web-compiler/wasm?size';
import wasm from '@myriaddreamin/typst-ts-web-compiler/wasm?url';
import type { Progress } from '../exporter.ts';
import bold from './fonts/BaiJamjuree-Bold.ttf?url';
import italic from './fonts/BaiJamjuree-Italic.ttf?url';
import regular from './fonts/BaiJamjuree-Regular.ttf?url';
import semiBold from './fonts/BaiJamjuree-SemiBold.ttf?url';

// Code is set in the same file as on the page.
const FONTS = [regular, italic, semiBold, bold, `${import.meta.env.BASE_URL}assets/fonts/JetBrainsMono-Regular.ttf`];

const MAIN = '/main.typ';
/** The compiler's own numbers for what to lay out, what to make and how much to say about a mistake. */
const PAGES = 0;
const PDF = 1;
const DIAGNOSTICS = 2;

let compiler: TypstCompiler | undefined;

/**
 * Loads Typst with its fonts, about 11 MB, once. The progress is that of the compiler alone, which is nearly all of it,
 * and counts the bytes that travel, which a website compresses.
 */
export async function loadCompiler(progress: (progress: Progress) => void): Promise<void> {
  compiler ??= await start(progress);
}

async function start(progress: (progress: Progress) => void): Promise<TypstCompiler> {
  const [program, ...fonts] = await Promise.all([download(progress), ...FONTS.map(async (url) => (await get(url)).arrayBuffer())]);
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

async function get(url: string): Promise<Response> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${response.status} ${response.statusText} for ${url}`);
  return response;
}

/** The compiler's program, telling `progress` as it arrives. */
async function download(progress: (progress: Progress) => void): Promise<Uint8Array<ArrayBuffer>> {
  const response = await get(wasm);
  // A compressed response gives its size as it travels but its bytes unpacked, so only the build knows how many come.
  const total = Number(response.headers.get('Content-Length') ?? wasmSize);
  const program = new Uint8Array(wasmSize);
  let at = 0;
  const reader = response.body!.getReader();
  for (let part = await reader.read(); !part.done; part = await reader.read()) {
    program.set(part.value, at);
    at += part.value.length;
    progress({ loaded: (at / wasmSize) * total, total });
  }
  return program;
}

/** The PDF of a Typst source, which reads `files` by their absolute paths. The same input gives the same bytes in every browser. */
export function compile(source: string, files: Map<string, Uint8Array>): Uint8Array<ArrayBuffer> {
  return inWorld(source, files, (world) => {
    const { result, diagnostics } = world.get_artifact(PDF, DIAGNOSTICS) as { result?: Uint8Array<ArrayBuffer>; diagnostics?: string[] };
    if (result === undefined) throw new Error(`Typst could not make the PDF:\n${diagnostics?.join('\n')}`);
    return result;
  });
}

/** Whether Typst reads a picture, which it tells by reading it; it keeps what it read for the PDF. */
export function reads(picture: Uint8Array): boolean {
  return inWorld('#image(read("/picture", encoding: none))', new Map([['/picture', picture]]), (world) => {
    const { hasError } = world.compile(PAGES, DIAGNOSTICS) as { hasError: boolean };
    return !hasError;
  });
}

/** What `use` makes of a source and its files, once `loadCompiler` is done. */
function inWorld<T>(source: string, files: Map<string, Uint8Array>, use: (world: TypstCompileWorld) => T): T {
  if (compiler === undefined) throw new Error('Typst has not been loaded.');
  compiler.reset_shadow();
  compiler.add_source(MAIN, source);
  for (const [path, content] of files) compiler.map_shadow(path, content);
  const world = compiler.snapshot(undefined, MAIN, undefined);
  try {
    return use(world);
  } finally {
    world.free();
  }
}
