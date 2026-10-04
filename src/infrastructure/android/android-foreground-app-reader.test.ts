import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DeviceId } from '../../domain/device/device-id.js';
import type { BootedDevice } from '../../domain/device/device.js';
import { FakeCommandRunner } from '../command/fake-command-runner.js';
import { Adb } from './adb.js';
import { AndroidForegroundAppReader } from './android-foreground-app-reader.js';

const fixture = (file: string): string => readFileSync(new URL(`./__fixtures__/${file}`, import.meta.url), 'utf8');
const capture = (kase: string) => ({
  exitCode: Number(fixture(`dumpsys-window.${kase}.exitcode.txt`).trim()),
  stdout: fixture(`dumpsys-window.${kase}.stdout.txt`),
  stderr: fixture(`dumpsys-window.${kase}.stderr.txt`),
});

const ADB = '/opt/sdk/platform-tools/adb';
const TIMEOUT_MS = 7_321;
const NOT_READY_HINT = 'call device_boot and wait for it to return';
const device: BootedDevice = {
  platform: 'android',
  type: 'emulator',
  name: DeviceId.parse('Pixel_9'),
  address: DeviceId.parse('emulator-5554'),
  state: 'booted',
};
const args = ['-s', 'emulator-5554', 'shell', 'dumpsys', 'window'];

function setup(kase: string) {
  const runner = new FakeCommandRunner();
  runner.respondWith(ADB, args, capture(kase));
  const reader = new AndroidForegroundAppReader(new Adb(runner, { adbPath: ADB, commandTimeoutMs: TIMEOUT_MS }));
  return { runner, reader };
}

describe('AndroidForegroundAppReader.read', () => {
  it('runs dumpsys window and returns the focused app', async () => {
    const { runner, reader } = setup('normal-app');
    expect(await reader.read(device)).toEqual({
      package: 'com.example.testapp',
      activity: 'com.example.testapp.MainActivity',
    });
    expect(runner.calls).toEqual([{ command: ADB, args, timeoutMs: TIMEOUT_MS }]);
  });

  it('returns null for the lock screen without an error', async () => {
    const { reader } = setup('lock-screen');
    expect(await reader.read(device)).toBeNull();
  });

  it.each(['mid-boot-offline', 'mid-boot-closed', 'mid-boot-no-service'])(
    'reports the %s capture as DEVICE_NOT_BOOTED',
    async (kase) => {
      const { reader } = setup(kase);
      await expect(reader.read(device)).rejects.toMatchObject({
        code: 'DEVICE_NOT_BOOTED',
        message: 'Device emulator-5554 has not finished booting',
        hint: NOT_READY_HINT,
      });
    },
  );

  it('reports another non-zero exit as COMMAND_FAILED', async () => {
    const runner = new FakeCommandRunner();
    runner.respondWith(ADB, args, { exitCode: 3, stderr: 'boom' });
    const reader = new AndroidForegroundAppReader(new Adb(runner, { adbPath: ADB, commandTimeoutMs: TIMEOUT_MS }));
    await expect(reader.read(device)).rejects.toMatchObject({ code: 'COMMAND_FAILED' });
  });
});
