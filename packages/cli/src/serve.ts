import { buildApp, buildIsStale, startServer } from '@kb/app/node';
import type { Output } from './output.ts';
import { openVault } from './vault.ts';

/** A fixed port lets open pages reconnect, and bookmarks keep working, after kb serve restarts. */
const DEFAULT_PORT = 4747;

export async function serve(args: string[], out: Output, err: Output): Promise<number> {
  let port = DEFAULT_PORT;
  if (args.length > 0) {
    if (args.length !== 2 || args[0] !== '--port' || !/^\d{1,5}$/.test(args[1]) || Number(args[1]) > 65535) {
      err.write('Usage: npx --no kb serve [--port <number>]\n');
      return 2;
    }
    port = Number(args[1]);
  }
  const vault = openVault(process.cwd(), err);
  if (vault === undefined) return 2;
  if (await buildIsStale()) {
    out.write('Building the app...\n');
    await buildApp();
  }
  try {
    // The process keeps running for as long as the server listens.
    const server = await startServer({ vault, port });
    out.write(`Serving ${vault.root} at ${server.url}\nPress Ctrl+C to stop.\n`);
    return 0;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EADDRINUSE') throw error;
    err.write(`Port ${port} is in use, perhaps by another kb serve. Stop it, or pick another port with --port.\n`);
    return 1;
  }
}
