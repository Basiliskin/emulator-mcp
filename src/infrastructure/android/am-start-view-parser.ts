import type { CommandOutput } from '../command/command-runner.js';

export type AmStartViewResult = 'opened' | 'no-handler' | 'error';

const lines = (text: string): string[] => text.split(/\r?\n/).map((line) => line.trim());

export function parseAmStartView(output: CommandOutput): AmStartViewResult {
  if (output.exitCode === 0 && lines(output.stdout).some((line) => line.startsWith('Starting: Intent'))) return 'opened';
  if (output.exitCode === 1 && lines(output.stderr).some((line) => line.includes('unable to resolve Intent'))) {
    return 'no-handler';
  }
  return 'error';
}
