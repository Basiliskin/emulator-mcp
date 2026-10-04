import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DeviceId } from '../../domain/device/device-id.js';
import type { BootedDevice } from '../../domain/device/device.js';
import { DomainError } from '../../domain/shared/errors.js';
import { FakeCommandRunner } from '../command/fake-command-runner.js';
import { Adb } from './adb.js';
import { AndroidScreenTapper } from './android-screen-tapper.js';

const fixture = (file: string): string => readFileSync(new URL(`./__fixtures__/${file}`, import.meta.url), 'utf8');

const tapCapture = (kase: string) => ({
  exitCode: Number(fixture(`input-tap.${kase}.exitcode.txt`).trim()),
  stdout: fixture(`input-tap.${kase}.stdout.txt`),
  stderr: fixture(`input-tap.${kase}.stderr.txt`),
});

const ADB = '/opt/sdk/platform-tools/adb';
const TIMEOUT_MS = 7_321;
const device: BootedDevice = {
  platform: 'android',
  type: 'emulator',
  name: DeviceId.parse('Pixel_9'),
  address: DeviceId.parse('emulator-5554'),
  state: 'booted',
};
const point = { x: 210, y: 273 };
const tapArgs = ['-s', 'emulator-5554', 'shell', 'input', 'tap', '210', '273'];

function setup() {
  const runner = new FakeCommandRunner();
  const tapper = new AndroidScreenTapper(new Adb(runner, { adbPath: ADB, commandTimeoutMs: TIMEOUT_MS }));
  return { runner, tapper };
}

async function rejection(promise: Promise<unknown>): Promise<unknown> {
  return promise.then(
    () => undefined,
    (error: unknown) => error,
  );
}

describe('AndroidScreenTapper.tap', () => {
  it('sends the point as input tap in exactly one call', async () => {
    const { runner, tapper } = setup();
    runner.respondWith(ADB, tapArgs, tapCapture('success'));
    await expect(tapper.tap(device, point)).resolves.toBeUndefined();
    expect(runner.calls).toEqual([{ command: ADB, args: tapArgs, timeoutMs: TIMEOUT_MS }]);
  });

  it('reports the mid-boot capture as DEVICE_NOT_BOOTED', async () => {
    const { runner, tapper } = setup();
    runner.respondWith(ADB, tapArgs, tapCapture('mid-boot'));
    expect(await rejection(tapper.tap(device, point))).toMatchObject({
      code: 'DEVICE_NOT_BOOTED',
      message: 'Device emulator-5554 has not finished booting',
      hint: 'call device_boot and wait for it to return',
    });
  });

  it('reports a Device that is not running as DEVICE_NOT_BOOTED', async () => {
    const { runner, tapper } = setup();
    runner.respondWith(ADB, tapArgs, tapCapture('device-not-running'));
    expect(await rejection(tapper.tap(device, point))).toMatchObject({
      code: 'DEVICE_NOT_BOOTED',
      message: 'Device emulator-5554 is not running',
      hint: 'call device_boot and wait for it to return',
    });
  });

  it('reports a non-zero exit no capture shows as COMMAND_FAILED', async () => {
    const { runner, tapper } = setup();
    runner.respondWith(ADB, tapArgs, { exitCode: 1, stderr: 'something odd\n' });
    const error = await rejection(tapper.tap(device, point));
    expect(error).toBeInstanceOf(DomainError);
    expect((error as DomainError).code).toBe('COMMAND_FAILED');
    expect((error as DomainError).message).toBe('adb shell input tap exited with code 1: something odd');
  });

  it('passes COMMAND_TIMEOUT from the runner through unchanged', async () => {
    const { runner, tapper } = setup();
    const timeout = new DomainError('COMMAND_TIMEOUT', 'adb timed out');
    runner.respondWithSequence(ADB, tapArgs, [timeout]);
    expect(await rejection(tapper.tap(device, point))).toBe(timeout);
  });
});
