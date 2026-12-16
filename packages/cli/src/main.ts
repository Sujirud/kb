import { backlinks } from './backlinks.ts';
import { catalog } from './catalog.ts';
import { check } from './check.ts';
import { fmt } from './fmt.ts';
import { mv } from './mv.ts';
import type { Output } from './output.ts';
import { search } from './search.ts';
import { serve } from './serve.ts';
import { site } from './site.ts';
import { usages } from './usages.ts';
import { widgets } from './widgets.ts';

interface Command {
  usage: string;
  summary: string;
  run(args: string[], out: Output, err: Output): Promise<number>;
}

const commands: Record<string, Command> = {
  check: {
    usage: 'check [paths]',
    summary: 'Check every note, or report only on the given files and folders',
    run: check,
  },
  fmt: {
    usage: 'fmt [paths]',
    summary: 'Write links with slugs and ids that tags lack, and fix line endings and the layout of tags, in every note or the given files and folders',
    run: fmt,
  },
  mv: {
    usage: 'mv <path> <new-path>',
    summary: 'Move or rename a note, by paths from notes/, and write a new slug into every link to it',
    run: mv,
  },
  search: {
    usage: 'search <query>',
    summary: 'List the notes that match the query, best first, with their paths, titles and summaries',
    run: search,
  },
  backlinks: {
    usage: 'backlinks <slug>',
    summary: 'List the notes that link to a note',
    run: backlinks,
  },
  widgets: {
    usage: 'widgets',
    summary: 'List the widgets each note shows, with their sizes and the libraries they load',
    run: widgets,
  },
  usages: {
    usage: 'usages <component>',
    summary: 'List every use of a component, by note and line',
    run: usages,
  },
  catalog: {
    usage: 'catalog [name]',
    summary: 'List the components a note can use, or show one with its attributes, guide and examples',
    run: catalog,
  },
  serve: {
    usage: 'serve [--port <number>]',
    summary: 'Serve the app to this computer only, at 127.0.0.1',
    run: serve,
  },
  site: {
    usage: 'site [--base <path>] [--out <folder>]',
    summary: 'Write the public website, without drafts, into _site/ or the given folder',
    run: site,
  },
  help: {
    usage: 'help',
    summary: 'List the commands',
    async run(_args, out) {
      out.write(usage());
      return 0;
    },
  },
};

function usage(): string {
  const width = Math.max(...Object.values(commands).map((c) => c.usage.length));
  const lines = Object.values(commands).map((c) => `  ${c.usage.padEnd(width)}  ${c.summary}`);
  return `Usage: npx --no kb <command>\n\nCommands:\n${lines.join('\n')}\n`;
}

export async function main(args: string[], out: Output, err: Output): Promise<number> {
  const [name = 'help', ...rest] = args;
  const command = Object.hasOwn(commands, name) ? commands[name] : undefined;
  if (!command) {
    err.write(`Unknown command "${name}".\n  See: npx --no kb help\n`);
    return 2;
  }
  return command.run(rest, out, err);
}
