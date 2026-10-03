import type { CommandOutput } from '../command/command-runner.js';

export type PmPermissionOutcome = 'accepted' | 'not-installed' | 'unknown-permission' | 'error';

// accepted: pm-grant.success, pm-revoke.success, *.variant-success, *.not-declared (exit 0, both streams empty)
// not-installed: pm-grant.unknown-package, pm-revoke.unknown-package (exit 1, stdout "Failure [package not found]")
// unknown-permission: pm-grant.unknown-permission, pm-revoke.unknown-permission (exit 255, Java IllegalArgumentException on stderr)
// pm-*.mid-boot (exit 20) and pm-*.device-not-running are mapped by Adb.shell before parsing.
const UNKNOWN_PERMISSION = /^java\.lang\.IllegalArgumentException: Unknown permission /m;

export function parsePmPermission(output: CommandOutput): PmPermissionOutcome {
  const stdout = output.stdout.trim();
  const stderr = output.stderr.trim();
  if (output.exitCode === 0 && stdout === '' && stderr === '') return 'accepted';
  if (output.exitCode === 1 && stdout === 'Failure [package not found]') return 'not-installed';
  if (output.exitCode === 255 && UNKNOWN_PERMISSION.test(stderr)) return 'unknown-permission';
  return 'error';
}
