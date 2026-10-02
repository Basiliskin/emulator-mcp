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

describe('AndroidAppInspector.isInstalled', () => {
  it.each([
    ['success', true],
    ['not-installed', false],
  ])('answers the %s capture with %s from exactly one pm path call', async (kase, installed) => {
    const { runner, inspector } = setup();
    runner.respondWith(ADB, PM_PATH, pmPath(kase));
    expect(await inspector.isInstalled(device, app)).toBe(installed);
    expect(runner.calls).toEqual([{ command: ADB, args: PM_PATH, timeoutMs: TIMEOUT_MS }]);
  });

  it('reports a Device that disappeared before pm path as DEVICE_NOT_BOOTED', async () => {
    const { runner, inspector } = setup();
    runner.respondWith(ADB, PM_PATH, pmPath('device-not-running'));
    const error = await rejection(inspector.isInstalled(device, app));
    expect(error.code).toBe('DEVICE_NOT_BOOTED');
    expect(error.message).toBe('Device emulator-5554 is not running');
    expect(error.hint).toBe('call device_boot and wait for it to return');
  });

  it('throws COMMAND_FAILED for an output shape no capture shows', async () => {
    const { runner, inspector } = setup();
    runner.respondWith(ADB, PM_PATH, { exitCode: 0, stdout: '', stderr: '' });
    expect((await rejection(inspector.isInstalled(device, app))).code).toBe('COMMAND_FAILED');
  });

  it('lets COMMAND_TIMEOUT from the runner through unchanged', async () => {
    const { runner, inspector } = setup();
    const timeout = new DomainError('COMMAND_TIMEOUT', 'adb did not finish within 7321 ms');
    runner.respondWithSequence(ADB, PM_PATH, [timeout]);
    expect(await rejection(inspector.isInstalled(device, app))).toBe(timeout);
  });
});
