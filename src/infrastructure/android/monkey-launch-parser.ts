import type { CommandOutput } from '../command/command-runner.js';

export type MonkeyLaunchResult = 'launched' | 'not-installed' | 'not-booted' | 'error';

const stdoutLines = (text: string): string[] => text.split(/\r?\n/).map((line) => line.trim());

export function parseMonkeyLaunch(output: CommandOutput): MonkeyLaunchResult {
  const lines = stdoutLines(output.stdout);
  if (output.exitCode === 0 && lines.includes('Events injected: 1')) return 'launched';
  if (output.exitCode === 252 && lines.includes('** No activities found to run, monkey aborted.')) {
    return 'not-installed';
  }
  if (output.exitCode === 137 && !lines.some((line) => line.startsWith('Events injected'))) return 'not-booted';
  return 'error';
}
