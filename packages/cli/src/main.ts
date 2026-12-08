interface Output {
  write(text: string): unknown;
}

interface Command {
  summary: string;
  run(args: string[], out: Output, err: Output): Promise<number>;
}

const commands: Record<string, Command> = {
  help: {
    summary: 'List the commands',
    async run(_args, out) {
      out.write(usage());
      return 0;
    },
  },
};

function usage(): string {
  const width = Math.max(...Object.keys(commands).map((name) => name.length));
  const lines = Object.entries(commands).map(([name, c]) => `  ${name.padEnd(width)}  ${c.summary}`);
  return `Usage: npx --no kb <command>\n\nCommands:\n${lines.join('\n')}\n`;
}

export async function main(args: string[], out: Output, err: Output): Promise<number> {
  const [name = 'help', ...rest] = args;
  const command = Object.hasOwn(commands, name) ? commands[name] : undefined;
  if (!command) {
    err.write(`Unknown command "${name}".\n  See: npx --no kb help\n`);
    return 1;
  }
  return command.run(rest, out, err);
}
