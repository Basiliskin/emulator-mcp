import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { AppId } from '../../domain/app/app-id.js';
import { DeviceId } from '../../domain/device/device-id.js';
import type { BootedDevice } from '../../domain/device/device.js';
import { DomainError } from '../../domain/shared/errors.js';
import { FakeCommandRunner } from '../command/fake-command-runner.js';
import { Adb } from './adb.js';
import { AndroidAppDataClearer } from './android-app-data-clearer.js';

const fixture = (file: string): string => readFileSync(new URL(`./__fixtures__/${file}`, import.meta.url), 'utf8');

const pmClear = (kase: string) => ({
  exitCode: Number(fixture(`pm-clear.${kase}.exitcode.txt`).trim()),
  stdout: fixture(`pm-clear.${kase}.stdout.txt`),
  stderr: fixture(`pm-clear.${kase}.stderr.txt`),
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
const app = AppId.parse('com.example.testapp');
const PM_CLEAR = ['-s', 'emulator-5554', 'shell', 'pm', 'clear', 'com.example.testapp'];

function setup() {
  const runner = new FakeCommandRunner();
  const clearer = new AndroidAppDataClearer(new Adb(runner, { adbPath: ADB, commandTimeoutMs: TIMEOUT_MS }));
  return { runner, clearer };
}

async function rejection(promise: Promise<unknown>): Promise<unknown> {
  return promise.then(
    () => undefined,
    (error: unknown) => error,
  );
}

describe('AndroidAppDataClearer.clearData', () => {
  it('resolves on the success capture after exactly one pm clear call', async () => {
    const { runner, clearer } = setup();
    runner.respondWith(ADB, PM_CLEAR, pmClear('success'));
    await clearer.clearData(device, app);
    expect(runner.calls).toEqual([{ command: ADB, args: PM_CLEAR, timeoutMs: TIMEOUT_MS }]);
  });

  it('reports the not-installed capture as APP_NOT_INSTALLED with the install hint', async () => {
    const { runner, clearer } = setup();
    runner.respondWith(ADB, PM_CLEAR, pmClear('not-installed'));
    const error = await rejection(clearer.clearData(device, app));
    expect(error).toBeInstanceOf(DomainError);
    expect(error).toMatchObject({
      code: 'APP_NOT_INSTALLED',
      message: 'App com.example.testapp is not installed on emulator-5554',
      hint: 'Install it with app_install, or check with app_info.',
    });
  });

  it('reports the mid-boot capture as DEVICE_NOT_BOOTED', async () => {
    const { runner, clearer } = setup();
    runner.respondWith(ADB, PM_CLEAR, pmClear('mid-boot'));
    const error = await rejection(clearer.clearData(device, app));
    expect(error).toMatchObject({
      code: 'DEVICE_NOT_BOOTED',
      message: 'Device emulator-5554 has not finished booting',
      hint: 'call device_boot and wait for it to return',
    });
  });

  it('reports a Device that is not running as DEVICE_NOT_BOOTED', async () => {
    const { runner, clearer } = setup();
    runner.respondWith(ADB, PM_CLEAR, pmClear('device-not-running'));
    const error = await rejection(clearer.clearData(device, app));
    expect(error).toMatchObject({
      code: 'DEVICE_NOT_BOOTED',
      message: 'Device emulator-5554 is not running',
      hint: 'call device_boot and wait for it to return',
    });
  });

  it('reports an output no capture shows as COMMAND_FAILED', async () => {
    const { runner, clearer } = setup();
    runner.respondWith(ADB, PM_CLEAR, { exitCode: 1, stderr: 'something odd\n' });
    const error = await rejection(clearer.clearData(device, app));
    expect(error).toBeInstanceOf(DomainError);
    expect((error as DomainError).code).toBe('COMMAND_FAILED');
    expect((error as DomainError).message).toMatch(/^adb shell pm clear exited with code 1/);
  });

  it('passes COMMAND_TIMEOUT from the runner through unchanged', async () => {
    const { runner, clearer } = setup();
    const timeout = new DomainError('COMMAND_TIMEOUT', 'adb timed out');
    runner.respondWithSequence(ADB, PM_CLEAR, [timeout]);
    expect(await rejection(clearer.clearData(device, app))).toBe(timeout);
  });
});
