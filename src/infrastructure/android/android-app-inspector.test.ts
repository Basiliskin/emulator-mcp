import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { AppId } from '../../domain/app/app-id.js';
import { DeviceId } from '../../domain/device/device-id.js';
import { DomainError } from '../../domain/shared/errors.js';
import { FakeCommandRunner } from '../command/fake-command-runner.js';
import { AndroidAppInspector } from './android-app-inspector.js';

const fixture = (file: string): string => readFileSync(new URL(`./__fixtures__/${file}`, import.meta.url), 'utf8');

const pmPath = (kase: string) => ({
  exitCode: Number(fixture(`pm-path.${kase}.exitcode.txt`).trim()),
  stdout: fixture(`pm-path.${kase}.stdout.txt`),
  stderr: fixture(`pm-path.${kase}.stderr.txt`),
});

const ADB = '/opt/sdk/platform-tools/adb';
const TIMEOUT_MS = 7_321;
const serial = DeviceId.parse('emulator-5554');
const app = AppId.parse('com.android.settings');
const PM_PATH = ['-s', 'emulator-5554', 'shell', 'pm', 'path', 'com.android.settings'];

function setup() {
  const runner = new FakeCommandRunner();
  const inspector = new AndroidAppInspector({ runner, adbPath: ADB, commandTimeoutMs: TIMEOUT_MS });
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
    expect(await inspector.isInstalled(serial, app)).toBe(installed);
    expect(runner.calls).toEqual([{ command: ADB, args: PM_PATH, timeoutMs: TIMEOUT_MS }]);
  });

  it('reports the mid-boot capture (package service not up yet) as DEVICE_NOT_BOOTED without probing boot state', async () => {
    const { runner, inspector } = setup();
    runner.respondWith(ADB, PM_PATH, pmPath('mid-boot'));
    const error = await rejection(inspector.isInstalled(serial, app));
    expect(error.code).toBe('DEVICE_NOT_BOOTED');
    expect(error.message).toBe('Device emulator-5554 has not finished booting');
    expect(error.hint).toBe('call device_boot and wait for it to return');
    expect(runner.calls).toEqual([{ command: ADB, args: PM_PATH, timeoutMs: TIMEOUT_MS }]);
  });

  it.each([
    ['another exit code', { exitCode: 1, stderr: "cmd: Can't find service: package\n" }],
    ['another missing service', { exitCode: 20, stderr: "cmd: Can't find service: activity\n" }],
    ['extra stderr text', { exitCode: 20, stderr: "cmd: Can't find service: package\nerror: closed\n" }],
    ['stdout output', { exitCode: 20, stdout: 'package:/x.apk\n', stderr: "cmd: Can't find service: package\n" }],
  ])('does not report a near-miss of the mid-boot output (%s) as DEVICE_NOT_BOOTED', async (_, output) => {
    const { runner, inspector } = setup();
    runner.respondWith(ADB, PM_PATH, output);
    expect((await rejection(inspector.isInstalled(serial, app))).code).toBe('COMMAND_FAILED');
  });

  it('throws COMMAND_FAILED carrying adb stderr for the device-not-running capture', async () => {
    const { runner, inspector } = setup();
    runner.respondWith(ADB, PM_PATH, pmPath('device-not-running'));
    const error = await rejection(inspector.isInstalled(serial, app));
    expect(error.code).toBe('COMMAND_FAILED');
    expect(error.message).toBe("adb shell pm path exited with code 1: adb: device 'emulator-5554' not found");
  });

  it('throws COMMAND_FAILED for an output shape no capture shows', async () => {
    const { runner, inspector } = setup();
    runner.respondWith(ADB, PM_PATH, { exitCode: 0, stdout: '', stderr: '' });
    expect((await rejection(inspector.isInstalled(serial, app))).code).toBe('COMMAND_FAILED');
  });

  it('throws ADB_NOT_FOUND when adb is missing', async () => {
    const { runner, inspector } = setup();
    runner.failNotFound(ADB, PM_PATH);
    expect((await rejection(inspector.isInstalled(serial, app))).code).toBe('ADB_NOT_FOUND');
  });

  it('lets COMMAND_TIMEOUT from the runner through unchanged', async () => {
    const { runner, inspector } = setup();
    const timeout = new DomainError('COMMAND_TIMEOUT', 'adb did not finish within 7321 ms');
    runner.respondWithSequence(ADB, PM_PATH, [timeout]);
    expect(await rejection(inspector.isInstalled(serial, app))).toBe(timeout);
  });
});
