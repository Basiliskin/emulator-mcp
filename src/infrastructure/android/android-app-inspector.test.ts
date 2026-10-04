import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { AppId } from '../../domain/app/app-id.js';
import { DeviceId } from '../../domain/device/device-id.js';
import type { BootedDevice } from '../../domain/device/device.js';
import { DomainError } from '../../domain/shared/errors.js';
import { FakeCommandRunner } from '../command/fake-command-runner.js';
import { Adb } from './adb.js';
import { AndroidAppInspector } from './android-app-inspector.js';

const fixture = (file: string): string => readFileSync(new URL(`./__fixtures__/${file}`, import.meta.url), 'utf8');

const pmPath = (kase: string) => ({
  exitCode: Number(fixture(`pm-path.${kase}.exitcode.txt`).trim()),
  stdout: fixture(`pm-path.${kase}.stdout.txt`),
  stderr: fixture(`pm-path.${kase}.stderr.txt`),
});

const dumpsys = (kase: string) => ({
  exitCode: Number(fixture(`dumpsys-package.${kase}.exitcode.txt`).trim()),
  stdout: fixture(`dumpsys-package.${kase}.stdout.txt`),
  stderr: fixture(`dumpsys-package.${kase}.stderr.txt`),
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
const PM_PATH = ['-s', 'emulator-5554', 'shell', 'pm', 'path', 'com.android.settings'];
const DUMPSYS = ['-s', 'emulator-5554', 'shell', 'dumpsys', 'package', 'com.android.settings'];
const call = (args: string[]) => ({ command: ADB, args, timeoutMs: TIMEOUT_MS });

function setup() {
  const runner = new FakeCommandRunner();
  const inspector = new AndroidAppInspector(new Adb(runner, { adbPath: ADB, commandTimeoutMs: TIMEOUT_MS }));
  return { runner, inspector };
}

async function rejection(promise: Promise<unknown>): Promise<DomainError> {
  const thrown: unknown = await promise.then(
    () => undefined,
    (error: unknown) => error,
  );
  expect(thrown).toBeInstanceOf(DomainError);
  return thrown as DomainError;
}

describe('AndroidAppInspector.inspect', () => {
  it('runs pm path then dumpsys package for an installed app and returns its details', async () => {
    const { runner, inspector } = setup();
    runner.respondWith(ADB, PM_PATH, pmPath('success'));
    runner.respondWith(ADB, DUMPSYS, dumpsys('settings'));
    expect(await inspector.inspect(device, app)).toStrictEqual({ versionCode: 36, versionName: '16' });
    expect(runner.calls).toEqual([call(PM_PATH), call(DUMPSYS)]);
  });

  it('asks only pm path for an absent app and returns undefined', async () => {
    const { runner, inspector } = setup();
    runner.respondWith(ADB, PM_PATH, pmPath('not-installed'));
    expect(await inspector.inspect(device, app)).toBeUndefined();
    expect(runner.calls).toEqual([call(PM_PATH)]);
  });

  it('reports a Device that disappeared before pm path as DEVICE_NOT_BOOTED', async () => {
    const { runner, inspector } = setup();
    runner.respondWith(ADB, PM_PATH, pmPath('device-not-running'));
    const error = await rejection(inspector.inspect(device, app));
    expect(error.code).toBe('DEVICE_NOT_BOOTED');
    expect(error.message).toBe('Device emulator-5554 is not running');
    expect(error.hint).toBe('call device_boot and wait for it to return');
  });

  it.each(['mid-boot-no-service', 'mid-boot-offline', 'mid-boot-not-found'])(
    'reports the %s capture of dumpsys package as DEVICE_NOT_BOOTED',
    async (kase) => {
      const { runner, inspector } = setup();
      runner.respondWith(ADB, PM_PATH, pmPath('success'));
      runner.respondWith(ADB, DUMPSYS, dumpsys(kase));
      const error = await rejection(inspector.inspect(device, app));
      expect(error.code).toBe('DEVICE_NOT_BOOTED');
      expect(error.hint).toBe('call device_boot and wait for it to return');
    },
  );

  it('keeps an unrelated dumpsys failure as COMMAND_FAILED rather than a boot problem', async () => {
    const { runner, inspector } = setup();
    runner.respondWith(ADB, PM_PATH, pmPath('success'));
    runner.respondWith(ADB, DUMPSYS, { exitCode: 1, stdout: '', stderr: 'boom' });
    expect((await rejection(inspector.inspect(device, app))).code).toBe('COMMAND_FAILED');
  });

  it('throws COMMAND_FAILED for a pm path shape no capture shows', async () => {
    const { runner, inspector } = setup();
    runner.respondWith(ADB, PM_PATH, { exitCode: 0, stdout: '', stderr: '' });
    expect((await rejection(inspector.inspect(device, app))).code).toBe('COMMAND_FAILED');
  });

  it('lets COMMAND_TIMEOUT from the runner through unchanged', async () => {
    const { runner, inspector } = setup();
    const timeout = new DomainError('COMMAND_TIMEOUT', 'adb did not finish within 7321 ms');
    runner.respondWithSequence(ADB, PM_PATH, [timeout]);
    expect(await rejection(inspector.inspect(device, app))).toBe(timeout);
  });
});
