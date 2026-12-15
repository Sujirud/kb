import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const bin = fileURLToPath(new URL('../bin/kb.ts', import.meta.url));

/** A vault in fixtures/check/, by the name of its folder. */
export function fixture(name: string): string {
  return fileURLToPath(new URL(`../../../fixtures/check/${name}/`, import.meta.url));
}

/** Runs kb in a folder, as an agent runs it there, and gives back what it printed and its exit code. */
export function kb(cwd: string, ...args: string[]): Promise<{ code: number; stdout: string; stderr: string }> {
  return new Promise((resolve) => {
    execFile(process.execPath, [bin, ...args], { cwd }, (error, stdout, stderr) => {
      resolve({ code: error ? Number(error.code) : 0, stdout, stderr });
    });
  });
}
