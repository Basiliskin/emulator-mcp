import type { CommandOutput } from '../command/command-runner.js';

export type PmClearOutcome = 'cleared' | 'not-installed' | 'error';

// cleared: pm-clear.success (exit 0, stdout "Success", empty stderr)
// not-installed: pm-clear.not-installed (exit 1, empty stdout, stderr "Failed")
// pm-clear.mid-boot (exit 20, "cmd: Can't find service") is mapped by Adb.shell before parsing.
const text = (value: string): string => value.trim();

export function parsePmClear(output: CommandOutput): PmClearOutcome {
  const stdout = text(output.stdout);
  const stderr = text(output.stderr);
  if (output.exitCode === 0 && stdout === 'Success' && stderr === '') return 'cleared';
  if (output.exitCode === 1 && stdout === '' && stderr === 'Failed') return 'not-installed';
  return 'error';
}
