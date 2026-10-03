import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { DeviceId } from "../../domain/device/device-id.js";
import type { BootedDevice } from "../../domain/device/device.js";
import { DomainError } from "../../domain/shared/errors.js";
import { FakeCommandRunner } from "../command/fake-command-runner.js";
import { Adb, NOT_READY_HINT } from "./adb.js";
import { AndroidScreenCapturer } from "./android-screen-capturer.js";

const fixture = (file: string): string =>
  readFileSync(new URL(`./__fixtures__/${file}`, import.meta.url), "utf8");
const summary = (file: string) =>
  JSON.parse(fixture(file)) as {
    exitCode: number;
    stderr: string;
    stdoutFirst32BytesHex: string;
  };

const ADB = "/opt/sdk/platform-tools/adb";
const device: BootedDevice = {
  platform: "android",
  type: "emulator",
  name: DeviceId.parse("Pixel_9"),
  address: DeviceId.parse("emulator-5554"),
  state: "booted",
};
const ARGV = ["-s", "emulator-5554", "exec-out", "screencap", "-p"];
const SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

function setup() {
  const runner = new FakeCommandRunner();
  const capturer = new AndroidScreenCapturer(
    new Adb(runner, { adbPath: ADB, commandTimeoutMs: 7_000 }),
  );
  return { runner, capturer };
}

async function rejection(promise: Promise<unknown>): Promise<DomainError> {
  return promise.then(
    () => {
      throw new Error("expected a rejection");
    },
    (error: unknown) => error as DomainError,
  );
}

describe("AndroidScreenCapturer", () => {
  it("returns the recorded PNG bytes unchanged and runs exactly screencap -p", async () => {
    const { runner, capturer } = setup();
    const head = Buffer.from(
      summary("screencap.success.summary.json").stdoutFirst32BytesHex,
      "hex",
    );
    const png = new Uint8Array([...head, ...new Uint8Array(64).fill(7)]);
    runner.respondWithBytes(ADB, ARGV, { stdout: png });
    expect(await capturer.capture(device)).toEqual(png);
    expect(runner.calls.map((call) => [call.command, call.args])).toEqual([
      [ADB, ARGV],
    ]);
  });

  it("accepts the shortest output that is longer than the signature", async () => {
    const { runner, capturer } = setup();
    const png = new Uint8Array([...SIGNATURE, 0]);
    runner.respondWithBytes(ADB, ARGV, { stdout: png });
    expect(await capturer.capture(device)).toEqual(png);
  });

  it("rejects empty output as SCREENSHOT_FAILED stating the length", async () => {
    const { runner, capturer } = setup();
    runner.respondWithBytes(ADB, ARGV, { stdout: new Uint8Array() });
    const error = await rejection(capturer.capture(device));
    expect(error.code).toBe("SCREENSHOT_FAILED");
    expect(error.message).toBe(
      "The device returned 0 bytes that are not a PNG image",
    );
    expect(error.hint).toBe("try again");
  });

  it("rejects text output as SCREENSHOT_FAILED without echoing the bytes", async () => {
    const { runner, capturer } = setup();
    runner.respondWithBytes(ADB, ARGV, {
      stdout: new TextEncoder().encode("SECRET screencap: error"),
    });
    const error = await rejection(capturer.capture(device));
    expect(error.code).toBe("SCREENSHOT_FAILED");
    expect(error.message).toContain("23 bytes");
    expect(error.message).not.toContain("SECRET");
  });

  it("rejects exactly the eight signature bytes with nothing after them", async () => {
    const { runner, capturer } = setup();
    runner.respondWithBytes(ADB, ARGV, { stdout: new Uint8Array(SIGNATURE) });
    expect((await rejection(capturer.capture(device))).code).toBe(
      "SCREENSHOT_FAILED",
    );
  });

  it("rejects a signature with the last byte wrong", async () => {
    const { runner, capturer } = setup();
    runner.respondWithBytes(ADB, ARGV, {
      stdout: new Uint8Array([...SIGNATURE.slice(0, 7), 0x0b, 0, 0]),
    });
    expect((await rejection(capturer.capture(device))).code).toBe(
      "SCREENSHOT_FAILED",
    );
  });

  it("passes the device-not-running error through unchanged", async () => {
    const { runner, capturer } = setup();
    const recorded = summary("screencap.device-not-running.summary.json");
    runner.respondWithBytes(ADB, ARGV, {
      exitCode: recorded.exitCode,
      stderr: recorded.stderr.replace(/'[^']*'/, "'emulator-5554'"),
    });
    const error = await rejection(capturer.capture(device));
    expect(error.code).toBe("DEVICE_NOT_BOOTED");
    expect(error.message).toBe("Device emulator-5554 is not running");
    expect(error.hint).toBe(NOT_READY_HINT);
  });

  it("passes a non-zero exit through as COMMAND_FAILED, not SCREENSHOT_FAILED", async () => {
    const { runner, capturer } = setup();
    runner.respondWithBytes(ADB, ARGV, {
      exitCode: 1,
      stderr: "screencap: boom\n",
    });
    expect((await rejection(capturer.capture(device))).code).toBe(
      "COMMAND_FAILED",
    );
  });
});
