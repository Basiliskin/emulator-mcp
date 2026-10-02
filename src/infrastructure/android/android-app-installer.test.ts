import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { AppPackageFile } from '../../domain/app/app-package-file.js';
import { DeviceId } from '../../domain/device/device-id.js';
import type { BootedDevice } from '../../domain/device/device.js';
import { DomainError } from '../../domain/shared/errors.js';
import { FakeCommandRunner } from '../command/fake-command-runner.js';
import { Adb } from './adb.js';
import { AndroidAppInstaller } from './android-app-installer.js';

const fixture = (file: string): string => readFileSync(new URL(`./__fixtures__/${file}`, import.meta.url), 'utf8');

const adbInstall = (kase: string) => ({
  exitCode: Number(fixture(`adb-install.${kase}.exitcode.txt`).trim()),
  stdout: fixture(`adb-install.${kase}.stdout.txt`),
  stderr: fixture(`adb-install.${kase}.stderr.txt`),
});

const ADB = '/opt/sdk/platform-tools/adb';
const COMMAND_TIMEOUT_MS = 7_321;
const INSTALL_TIMEOUT_MS = 35_000;
const bootedAt = (address: string): BootedDevice => ({
  platform: 'android',
  type: 'emulator',
  name: DeviceId.parse('Pixel_9'),
  address: DeviceId.parse(address),
  state: 'booted',
});
const device = bootedAt('emulator-5554');
const file = AppPackageFile.parse('/tmp/apps/test-app.apk');
const INSTALL = ['-s', 'emulator-5554', 'install', '-r', '/tmp/apps/test-app.apk'];

function setup() {
  const runner = new FakeCommandRunner();
  const installer = new AndroidAppInstaller(new Adb(runner, { adbPath: ADB, commandTimeoutMs: COMMAND_TIMEOUT_MS }), {
    installTimeoutMs: INSTALL_TIMEOUT_MS,
  });
  return { runner, installer };
}

async function rejection(promise: Promise<unknown>): Promise<unknown> {
  return promise.then(
    () => undefined,
    (error: unknown) => error,
  );
}

describe('AndroidAppInstaller.install', () => {
  it('resolves on the first-install capture after one install call with the install timeout', async () => {
    const { runner, installer } = setup();
    runner.respondWith(ADB, INSTALL, adbInstall('first-install'));
    await installer.install(device, file);
    expect(runner.calls).toEqual([{ command: ADB, args: INSTALL, timeoutMs: INSTALL_TIMEOUT_MS }]);
  });

  it.each(['reinstall', 'no-launcher'])('resolves on the %s capture', async (kase) => {
    const { runner, installer } = setup();
    runner.respondWith(ADB, INSTALL, adbInstall(kase));
    await expect(installer.install(device, file)).resolves.toBeUndefined();
  });

  it('reports the corrupt-file capture as APP_INSTALL_FAILED carrying the device reason', async () => {
    const { runner, installer } = setup();
    runner.respondWith(ADB, INSTALL, adbInstall('corrupt-file'));
    const error = await rejection(installer.install(device, file));
    expect(error).toBeInstanceOf(DomainError);
    expect((error as DomainError).code).toBe('APP_INSTALL_FAILED');
    expect((error as DomainError).message).toContain('INSTALL_PARSE_FAILED_NOT_APK');
    expect((error as DomainError).hint).toBeTruthy();
  });

  it('reports the missing-file capture as INVALID_ARGUMENT naming the path it was given', async () => {
    const { runner, installer } = setup();
    runner.respondWith(ADB, INSTALL, adbInstall('missing-file'));
    const error = await rejection(installer.install(device, file));
    expect(error).toBeInstanceOf(DomainError);
    expect((error as DomainError).code).toBe('INVALID_ARGUMENT');
    expect((error as DomainError).message).toContain('/tmp/apps/test-app.apk');
    expect((error as DomainError).message).not.toContain('does-not-exist.apk');
    expect((error as DomainError).hint).toBeTruthy();
  });

  it('reports the mid-boot capture as DEVICE_NOT_BOOTED', async () => {
    const { runner, installer } = setup();
    runner.respondWith(ADB, INSTALL, adbInstall('mid-boot'));
    const error = await rejection(installer.install(device, file));
    expect(error).toMatchObject({
      code: 'DEVICE_NOT_BOOTED',
      message: 'Device emulator-5554 has not finished booting',
      hint: 'call device_boot and wait for it to return',
    });
  });

  it('reports exit 0 without a Success line as COMMAND_FAILED', async () => {
    const { runner, installer } = setup();
    runner.respondWith(ADB, INSTALL, { exitCode: 0, stdout: 'Performing Streamed Install\n' });
    const error = await rejection(installer.install(device, file));
    expect(error).toBeInstanceOf(DomainError);
    expect((error as DomainError).code).toBe('COMMAND_FAILED');
    expect((error as DomainError).message).toMatch(/^adb install exited with code 0/);
  });

  it('passes the Adb not-running error through unchanged', async () => {
    const { runner, installer } = setup();
    const gone = bootedAt('emulator-5556');
    runner.respondWith(ADB, ['-s', 'emulator-5556', 'install', '-r', '/tmp/apps/test-app.apk'], adbInstall('device-not-running'));
    const error = await rejection(installer.install(gone, file));
    expect(error).toMatchObject({
      code: 'DEVICE_NOT_BOOTED',
      message: 'Device emulator-5556 is not running',
      hint: 'call device_boot and wait for it to return',
    });
  });
});
