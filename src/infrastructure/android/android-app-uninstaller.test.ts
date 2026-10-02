import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { AppId } from '../../domain/app/app-id.js';
import { DeviceId } from '../../domain/device/device-id.js';
import type { BootedDevice } from '../../domain/device/device.js';
import { DomainError } from '../../domain/shared/errors.js';
import { FakeCommandRunner } from '../command/fake-command-runner.js';
import { Adb } from './adb.js';
import { AndroidAppUninstaller } from './android-app-uninstaller.js';

const fixture = (file: string): string => readFileSync(new URL(`./__fixtures__/${file}`, import.meta.url), 'utf8');

const adbUninstall = (kase: string) => ({
  exitCode: Number(fixture(`adb-uninstall.${kase}.exitcode.txt`).trim()),
  stdout: fixture(`adb-uninstall.${kase}.stdout.txt`),
  stderr: fixture(`adb-uninstall.${kase}.stderr.txt`),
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
const ARGS = ['-s', 'emulator-5554', 'uninstall', 'com.example.testapp'];

function setup() {
  const runner = new FakeCommandRunner();
  const uninstaller = new AndroidAppUninstaller(new Adb(runner, { adbPath: ADB, commandTimeoutMs: TIMEOUT_MS }));
  return { runner, uninstaller };
}

async function rejection(promise: Promise<unknown>): Promise<unknown> {
  return promise.then(
    () => undefined,
    (error: unknown) => error,
  );
}

// DEVICE_NOT_BOOTED rules (mid-boot, device not running) are asserted in adb.test.ts, not here.
describe('AndroidAppUninstaller.uninstall', () => {
  it('resolves on the success capture after exactly one uninstall call', async () => {
    const { runner, uninstaller } = setup();
    runner.respondWith(ADB, ARGS, adbUninstall('success'));
    await uninstaller.uninstall(device, app);
    expect(runner.calls).toEqual([{ command: ADB, args: ARGS, timeoutMs: TIMEOUT_MS }]);
  });

  it('reports the not-installed capture as APP_NOT_INSTALLED with the app_info hint', async () => {
    const { runner, uninstaller } = setup();
    runner.respondWith(ADB, ARGS, adbUninstall('not-installed'));
    const error = await rejection(uninstaller.uninstall(device, app));
    expect(error).toBeInstanceOf(DomainError);
    expect(error).toMatchObject({
      code: 'APP_NOT_INSTALLED',
      message: 'App com.example.testapp is not installed on emulator-5554',
      hint: 'Check with app_info; if it reports the app installed, the device refused to remove it.',
    });
  });

  it('shows an unexpected stdout failure as the COMMAND_FAILED reason', async () => {
    const { runner, uninstaller } = setup();
    runner.respondWith(ADB, ARGS, { exitCode: 1, stdout: 'Failure [DELETE_FAILED_DEVICE_POLICY_MANAGER]\n', stderr: '' });
    const error = await rejection(uninstaller.uninstall(device, app));
    expect(error).toBeInstanceOf(DomainError);
    expect(error).toMatchObject({
      code: 'COMMAND_FAILED',
      message: 'adb uninstall exited with code 1: Failure [DELETE_FAILED_DEVICE_POLICY_MANAGER]',
    });
    expect((error as DomainError).hint).toBeUndefined();
  });

  it('reports exit 0 with empty output as COMMAND_FAILED with an empty reason', async () => {
    const { runner, uninstaller } = setup();
    runner.respondWith(ADB, ARGS, { exitCode: 0, stdout: '', stderr: '' });
    const error = await rejection(uninstaller.uninstall(device, app));
    expect(error).toMatchObject({ code: 'COMMAND_FAILED', message: 'adb uninstall exited with code 0: ' });
    expect((error as DomainError).hint).toBeUndefined();
  });

  it('prefers stderr over stdout for the COMMAND_FAILED reason', async () => {
    const { runner, uninstaller } = setup();
    runner.respondWith(ADB, ARGS, { exitCode: 1, stdout: 'stdout detail\n', stderr: 'stderr detail\n' });
    const error = (await rejection(uninstaller.uninstall(device, app))) as DomainError;
    expect(error.code).toBe('COMMAND_FAILED');
    expect(error.message.endsWith('stderr detail')).toBe(true);
    expect(error.message).not.toContain('stdout detail');
  });

  it('passes COMMAND_TIMEOUT from the runner through unchanged', async () => {
    const { runner, uninstaller } = setup();
    const timeout = new DomainError('COMMAND_TIMEOUT', 'adb timed out');
    runner.respondWithSequence(ADB, ARGS, [timeout]);
    expect(await rejection(uninstaller.uninstall(device, app))).toBe(timeout);
  });
});
