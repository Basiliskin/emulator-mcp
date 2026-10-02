import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { AppId } from '../../domain/app/app-id.js';
import { DeviceId } from '../../domain/device/device-id.js';
import type { BootedDevice } from '../../domain/device/device.js';
import { DomainError } from '../../domain/shared/errors.js';
import { FakeCommandRunner } from '../command/fake-command-runner.js';
import { Adb } from './adb.js';
import { AndroidAppLauncher } from './android-app-launcher.js';

const fixture = (file: string): string => readFileSync(new URL(`./__fixtures__/${file}`, import.meta.url), 'utf8');

const monkeyLaunch = (kase: string) => ({
  exitCode: Number(fixture(`monkey-launch.${kase}.exitcode.txt`).trim()),
  stdout: fixture(`monkey-launch.${kase}.stdout.txt`),
  stderr: fixture(`monkey-launch.${kase}.stderr.txt`),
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
const MONKEY = [
  '-s',
  'emulator-5554',
  'shell',
  'monkey',
  '-p',
  'com.android.settings',
  '-c',
  'android.intent.category.LAUNCHER',
  '1',
];

function setup() {
  const runner = new FakeCommandRunner();
  const launcher = new AndroidAppLauncher(new Adb(runner, { adbPath: ADB, commandTimeoutMs: TIMEOUT_MS }));
  return { runner, launcher };
}

async function rejection(promise: Promise<unknown>): Promise<unknown> {
  return promise.then(
    () => undefined,
    (error: unknown) => error,
  );
}

describe('AndroidAppLauncher.launch', () => {
  it('resolves on the success capture after exactly one monkey call', async () => {
    const { runner, launcher } = setup();
    runner.respondWith(ADB, MONKEY, monkeyLaunch('success'));
    await launcher.launch(device, app);
    expect(runner.calls).toEqual([{ command: ADB, args: MONKEY, timeoutMs: TIMEOUT_MS }]);
  });

  it('reports the not-installed capture as APP_NOT_INSTALLED', async () => {
    const { runner, launcher } = setup();
    runner.respondWith(ADB, MONKEY, monkeyLaunch('not-installed'));
    const error = await rejection(launcher.launch(device, app));
    expect(error).toBeInstanceOf(DomainError);
    expect(error).toMatchObject({
      code: 'APP_NOT_INSTALLED',
      message: 'App com.android.settings is not installed on emulator-5554',
      hint: 'The app is not installed or has no launcher activity; check with app_info.',
    });
  });

  it('reports the mid-boot capture as DEVICE_NOT_BOOTED', async () => {
    const { runner, launcher } = setup();
    runner.respondWith(ADB, MONKEY, monkeyLaunch('mid-boot'));
    const error = await rejection(launcher.launch(device, app));
    expect(error).toMatchObject({
      code: 'DEVICE_NOT_BOOTED',
      message: 'Device emulator-5554 has not finished booting',
      hint: 'call device_boot and wait for it to return',
    });
  });

  it('reports a Device that is not running as DEVICE_NOT_BOOTED', async () => {
    const { runner, launcher } = setup();
    runner.respondWith(ADB, MONKEY, monkeyLaunch('device-not-running'));
    const error = await rejection(launcher.launch(device, app));
    expect(error).toMatchObject({
      code: 'DEVICE_NOT_BOOTED',
      message: 'Device emulator-5554 is not running',
      hint: 'call device_boot and wait for it to return',
    });
  });

  it('reports an output no capture shows as COMMAND_FAILED', async () => {
    const { runner, launcher } = setup();
    runner.respondWith(ADB, MONKEY, { exitCode: 1, stderr: 'something odd\n' });
    const error = await rejection(launcher.launch(device, app));
    expect(error).toBeInstanceOf(DomainError);
    expect((error as DomainError).code).toBe('COMMAND_FAILED');
    expect((error as DomainError).message).toMatch(/^adb shell monkey exited with code 1/);
  });

  it('passes COMMAND_TIMEOUT from the runner through unchanged', async () => {
    const { runner, launcher } = setup();
    const timeout = new DomainError('COMMAND_TIMEOUT', 'adb timed out');
    runner.respondWithSequence(ADB, MONKEY, [timeout]);
    expect(await rejection(launcher.launch(device, app))).toBe(timeout);
  });
});
