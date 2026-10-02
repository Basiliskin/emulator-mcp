import type { CommandOutput } from '../command/command-runner.js';

export type PmPathResult = 'installed' | 'not-installed' | 'error';

const lines = (text: string): string[] =>
  text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line !== '');

export function parsePmPath(output: CommandOutput): PmPathResult {
  const stdout = lines(output.stdout);
  const stderr = lines(output.stderr);
  if (output.exitCode === 0 && stdout.some((line) => line.startsWith('package:'))) return 'installed';
  if (output.exitCode === 1 && stdout.length === 0 && stderr.length === 0) return 'not-installed';
  return 'error';
}
