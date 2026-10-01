import type { CommandOutput } from '../command/command-runner.js';

export function parseBootCompleted(output: CommandOutput): boolean {
  return output.exitCode === 0 && output.stdout.trim() === '1';
}
