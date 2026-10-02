import type { CommandOutput } from '../command/command-runner.js';

export type AdbUninstallOutcome = 'uninstalled' | 'not-installed' | 'error';

// mid-boot and device-not-running are raised by Adb.uninstall before the parser is reached.
export function parseAdbUninstall(output: CommandOutput): AdbUninstallOutcome {
  const stdout = output.stdout.trim();
  const stderr = output.stderr.trim();
  if (output.exitCode === 0 && stdout === 'Success' && stderr === '') return 'uninstalled';
  if (output.exitCode === 1 && stdout === 'Failure [DELETE_FAILED_INTERNAL_ERROR]' && stderr === '') {
    return 'not-installed';
  }
  return 'error';
}
