import type { CommandOutput } from "../command/command-runner.js";

export type AdbInstallOutcome =
  | { kind: "installed" }
  | { kind: "rejected"; reason: string }
  | { kind: "missing-file" }
  | { kind: "not-booted" }
  | { kind: "error" };

const SERVICE_MISSING_LINE = /^cmd: Can't find service: \S+$/;
const SERVICE_MISSING_TAIL = /: cmd: Can't find service: \S+$/;
const REJECTION = /Failure \[(.+)\]$/;

const lines = (text: string): string[] =>
  text.split(/\r?\n/).map((line) => line.trim());

export function parseAdbInstall(output: CommandOutput): AdbInstallOutcome {
  const out = lines(output.stdout);
  const err = lines(output.stderr);
  if (output.exitCode === 0)
    return out.includes("Success") ? { kind: "installed" } : { kind: "error" };

  if (
    out.some((line) => SERVICE_MISSING_LINE.test(line)) ||
    err.some((line) => SERVICE_MISSING_TAIL.test(line))
  ) {
    return { kind: "not-booted" };
  }
  for (const line of err) {
    const reason = REJECTION.exec(line)?.[1];
    if (reason !== undefined) return { kind: "rejected", reason };
  }
  if (
    err.some(
      (line) =>
        line.startsWith("adb: failed to stat ") &&
        line.endsWith(": No such file or directory"),
    )
  ) {
    return { kind: "missing-file" };
  }
  return { kind: "error" };
}
