import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  parseAdbInstall,
  type AdbInstallOutcome,
} from "./adb-install-parser.js";

const fixture = (file: string): string =>
  readFileSync(new URL(`./__fixtures__/${file}`, import.meta.url), "utf8");

const adbInstall = (kase: string) => ({
  exitCode: Number(fixture(`adb-install.${kase}.exitcode.txt`).trim()),
  stdout: fixture(`adb-install.${kase}.stdout.txt`),
  stderr: fixture(`adb-install.${kase}.stderr.txt`),
});

const expected: Record<string, AdbInstallOutcome> = {
  "first-install": { kind: "installed" },
  reinstall: { kind: "installed" },
  "no-launcher": { kind: "installed" },
  "corrupt-file": {
    kind: "rejected",
    reason:
      "INSTALL_PARSE_FAILED_NOT_APK: Failed to parse /data/app/vmdl2102591284.tmp/base.apk: Failed to load asset path /data/app/vmdl2102591284.tmp/base.apk",
  },
  "missing-file": { kind: "missing-file" },
  "mid-boot": { kind: "not-booted" },
  // Adb.install turns this output into DEVICE_NOT_BOOTED before the parser is reached
  "device-not-running": { kind: "error" },
};

const capturedCases = readdirSync(new URL("./__fixtures__/", import.meta.url))
  .map((file) => /^adb-install\.(.+)\.exitcode\.txt$/.exec(file)?.[1])
  .filter((kase): kase is string => kase !== undefined);

const success = adbInstall("first-install");

describe("parseAdbInstall", () => {
  it("has an expectation for every captured adb-install case", () => {
    expect(capturedCases.sort()).toEqual(Object.keys(expected).sort());
  });

  it.each(Object.entries(expected))(
    "reads the %s capture as %j",
    (kase, outcome) => {
      expect(parseAdbInstall(adbInstall(kase))).toEqual(outcome);
    },
  );

  it("keeps the whole rejection reason without brackets or trailing whitespace", () => {
    const outcome = parseAdbInstall(adbInstall("corrupt-file"));
    expect(
      outcome.kind === "rejected" &&
        outcome.reason.startsWith("INSTALL_PARSE_FAILED_NOT_APK:"),
    ).toBe(true);
    expect(
      outcome.kind === "rejected" && /^Failure|\]$|\s$/.test(outcome.reason),
    ).toBe(false);
  });

  it.each([
    [
      "exit 0 with progress lines but no Success",
      {
        exitCode: 0,
        stdout: "Serving...\nPerforming Streamed Install\n",
        stderr: "",
      },
    ],
    [
      "exit 1 with a Success line",
      { exitCode: 1, stdout: "Success\n", stderr: "" },
    ],
    [
      "exit 0 with Success only on stderr",
      { exitCode: 0, stdout: "Serving...\n", stderr: "Success\n" },
    ],
    [
      "exit 0 with the service-missing line",
      { exitCode: 0, stdout: "cmd: Can't find service: package\n", stderr: "" },
    ],
    [
      "exit 0 with a line that merely contains Success",
      { exitCode: 0, stdout: "Successfully pushed\n", stderr: "" },
    ],
    ["exit 0 with empty output", { exitCode: 0, stdout: "", stderr: "" }],
    ["exit 1 with empty output", { exitCode: 1, stdout: "", stderr: "" }],
  ])("reads %s as error", (_, output) => {
    expect(parseAdbInstall(output)).toEqual({ kind: "error" });
  });

  it("reads a success capture with CRLF line endings as installed", () => {
    const crlf = {
      ...success,
      stdout: success.stdout.replace(/\n/g, "\r\n"),
      stderr: success.stderr.replace(/\n/g, "\r\n"),
    };
    expect(parseAdbInstall(crlf)).toEqual({ kind: "installed" });
  });

  it("reads a missing file with spaces in the path as missing-file", () => {
    const stderr =
      "adb: failed to stat /tmp/my apps/a b.apk: No such file or directory\n";
    expect(parseAdbInstall({ exitCode: 1, stdout: "", stderr })).toEqual({
      kind: "missing-file",
    });
  });

  it("keeps the full reason when the path in the line contains a colon and brackets", () => {
    const stderr =
      "adb: failed to install /tmp/a: b [1].apk: Failure [INSTALL_FAILED_OLDER_SDK: needs: 30]\n";
    expect(parseAdbInstall({ exitCode: 1, stdout: "", stderr })).toEqual({
      kind: "rejected",
      reason: "INSTALL_FAILED_OLDER_SDK: needs: 30",
    });
  });

  it("reads the service-missing text as not-booted ahead of a Failure line", () => {
    const output = {
      exitCode: 1,
      stdout: "cmd: Can't find service: package\n",
      stderr:
        "adb: failed to install /tmp/a.apk: Failure [INSTALL_FAILED_INTERNAL_ERROR: x]\n",
    };
    expect(parseAdbInstall(output)).toEqual({ kind: "not-booted" });
  });
});
