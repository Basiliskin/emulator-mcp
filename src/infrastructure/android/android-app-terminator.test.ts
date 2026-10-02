import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { AppId } from '../../domain/app/app-id.js';
import { DeviceId } from '../../domain/device/device-id.js';
import type { BootedDevice } from '../../domain/device/device.js';
import { DomainError } from '../../domain/shared/errors.js';
import { FakeCommandRunner } from '../command/fake-command-runner.js';
import { Adb } from './adb.js';
import { AndroidAppTerminator } from './android-app-terminator.js';

const fixture = (file: string): string => readFileSync(new URL(`./__fixtures__/${file}`, import.meta.url), 'utf8');

const forceStop = (kase: string) => ({
  exitCode: Number(fixture(`am-force-stop.${kase}.exitcode.txt`).trim()),
  stdout: fixture(`am-force-stop.${kase}.stdout.txt`),
  stderr: fixture(`am-force-stop.${kase}.stderr.txt`),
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
const app = AppId.parse('com.android.settings');
const FORCE_STOP = ['-s', 'emulator-5554', 'shell', 'am', 'force-stop', 'com.android.settings'];

function setup() {
  const runner = new FakeCommandRunner();
  const terminator = new AndroidAppTerminator(new Adb(runner, { adbPath: ADB, commandTimeoutMs: TIMEOUT_MS }));
  return { runner, terminator };
}

async function rejection(promise: Promise<unknown>): Promise<unknown> {
  return promise.then(
    () => undefined,
    (error: unknown) => error,
  );
}

describe('AndroidAppTerminator.terminate', () => {
  it('resolves on the success capture after exactly one force-stop call', async () => {
    const { runner, terminator } = setup();
    runner.respondWith(ADB, FORCE_STOP, forceStop('success'));
    await terminator.terminate(device, app);
    expect(runner.calls).toEqual([{ command: ADB, args: FORCE_STOP, timeoutMs: TIMEOUT_MS }]);
  });

  it('resolves for an app that is not installed, whose capture is identical to success', async () => {
    const { runner, terminator } = setup();
    runner.respondWith(ADB, FORCE_STOP, forceStop('not-installed'));
    await expect(terminator.terminate(device, app)).resolves.toBeUndefined();
  });

  it('reports the mid-boot capture as DEVICE_NOT_BOOTED', async () => {
    const { runner, terminator } = setup();
    runner.respondWith(ADB, FORCE_STOP, forceStop('mid-boot'));
    const error = await rejection(terminator.terminate(device, app));
    expect(error).toMatchObject({
      code: 'DEVICE_NOT_BOOTED',
      message: 'Device emulator-5554 has not finished booting',
      hint: 'call device_boot and wait for it to return',
    });
  });

  it('reports a Device that is not running as DEVICE_NOT_BOOTED', async () => {
    const { runner, terminator } = setup();
    runner.respondWith(ADB, FORCE_STOP, forceStop('device-not-running'));
    const error = await rejection(terminator.terminate(device, app));
    expect(error).toMatchObject({
      code: 'DEVICE_NOT_BOOTED',
      message: 'Device emulator-5554 is not running',
      hint: 'call device_boot and wait for it to return',
    });
  });

  it('reports a non-zero exit no capture shows as COMMAND_FAILED', async () => {
    const { runner, terminator } = setup();
    runner.respondWith(ADB, FORCE_STOP, { exitCode: 1, stderr: 'something odd\n' });
    const error = await rejection(terminator.terminate(device, app));
    expect(error).toBeInstanceOf(DomainError);
    expect((error as DomainError).code).toBe('COMMAND_FAILED');
    expect((error as DomainError).message).toMatch(/^adb shell am force-stop exited with code 1/);
  });

  it('still resolves when a zero exit carries unexpected stdout', async () => {
    const { runner, terminator } = setup();
    runner.respondWith(ADB, FORCE_STOP, { exitCode: 0, stdout: 'unexpected\n' });
    await expect(terminator.terminate(device, app)).resolves.toBeUndefined();
  });

  it('passes COMMAND_TIMEOUT from the runner through unchanged', async () => {
    const { runner, terminator } = setup();
    const timeout = new DomainError('COMMAND_TIMEOUT', 'adb timed out');
    runner.respondWithSequence(ADB, FORCE_STOP, [timeout]);
    expect(await rejection(terminator.terminate(device, app))).toBe(timeout);
  });
});
