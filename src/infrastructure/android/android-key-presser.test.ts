import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DeviceId } from '../../domain/device/device-id.js';
import type { BootedDevice } from '../../domain/device/device.js';
import { KEY_NAMES, type Key } from '../../domain/input/key.js';
import { DomainError } from '../../domain/shared/errors.js';
import { FakeCommandRunner } from '../command/fake-command-runner.js';
import { Adb } from './adb.js';
import { AndroidKeyPresser } from './android-key-presser.js';

const fixture = (file: string): string => readFileSync(new URL(`./__fixtures__/${file}`, import.meta.url), 'utf8');

const keyevent = (kase: string) => ({
  exitCode: Number(fixture(`input-keyevent.${kase}.exitcode.txt`).trim()),
  stdout: fixture(`input-keyevent.${kase}.stdout.txt`),
  stderr: fixture(`input-keyevent.${kase}.stderr.txt`),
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
const keyevents = (code: string) => ['-s', 'emulator-5554', 'shell', 'input', 'keyevent', code];

const KEY_CODES: ReadonlyArray<readonly [Key, string]> = [
  ['back', '4'],
  ['home', '3'],
  ['enter', '66'],
  ['delete', '67'],
  ['app_switch', '187'],
  ['power', '26'],
  ['volume_up', '24'],
  ['volume_down', '25'],
];

function setup() {
  const runner = new FakeCommandRunner();
  const presser = new AndroidKeyPresser(new Adb(runner, { adbPath: ADB, commandTimeoutMs: TIMEOUT_MS }));
  return { runner, presser };
}

async function rejection(promise: Promise<unknown>): Promise<unknown> {
  return promise.then(
    () => undefined,
    (error: unknown) => error,
  );
}

describe('AndroidKeyPresser.press', () => {
  it('has a key code for every Key', () => {
    expect(KEY_CODES.map(([key]) => key)).toEqual([...KEY_NAMES]);
  });

  it.each(KEY_CODES)('sends %s as key code %s in exactly one call', async (key, code) => {
    const { runner, presser } = setup();
    runner.respondWith(ADB, keyevents(code), keyevent('success'));
    await presser.press(device, key);
    expect(runner.calls).toEqual([{ command: ADB, args: keyevents(code), timeoutMs: TIMEOUT_MS }]);
  });

  it('reports the mid-boot capture as DEVICE_NOT_BOOTED', async () => {
    const { runner, presser } = setup();
    runner.respondWith(ADB, keyevents('3'), keyevent('mid-boot'));
    const error = await rejection(presser.press(device, 'home'));
    expect(error).toMatchObject({
      code: 'DEVICE_NOT_BOOTED',
      message: 'Device emulator-5554 has not finished booting',
      hint: 'call device_boot and wait for it to return',
    });
  });

  it('reports a Device that is not running as DEVICE_NOT_BOOTED', async () => {
    const { runner, presser } = setup();
    runner.respondWith(ADB, keyevents('3'), keyevent('device-not-running'));
    const error = await rejection(presser.press(device, 'home'));
    expect(error).toMatchObject({
      code: 'DEVICE_NOT_BOOTED',
      message: 'Device emulator-5554 is not running',
      hint: 'call device_boot and wait for it to return',
    });
  });

  it('reports a non-zero exit no capture shows as COMMAND_FAILED', async () => {
    const { runner, presser } = setup();
    runner.respondWith(ADB, keyevents('3'), { exitCode: 1, stderr: 'something odd\n' });
    const error = await rejection(presser.press(device, 'home'));
    expect(error).toBeInstanceOf(DomainError);
    expect((error as DomainError).code).toBe('COMMAND_FAILED');
    expect((error as DomainError).message).toBe('adb shell input keyevent exited with code 1: something odd');
  });

  it('still resolves when a zero exit carries unexpected stdout', async () => {
    const { runner, presser } = setup();
    runner.respondWith(ADB, keyevents('3'), { exitCode: 0, stdout: 'unexpected\n' });
    await expect(presser.press(device, 'home')).resolves.toBeUndefined();
  });

  it('passes COMMAND_TIMEOUT from the runner through unchanged', async () => {
    const { runner, presser } = setup();
    const timeout = new DomainError('COMMAND_TIMEOUT', 'adb timed out');
    runner.respondWithSequence(ADB, keyevents('3'), [timeout]);
    expect(await rejection(presser.press(device, 'home'))).toBe(timeout);
  });
});
