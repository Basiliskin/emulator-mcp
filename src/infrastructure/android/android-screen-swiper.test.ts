import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DeviceId } from '../../domain/device/device-id.js';
import type { BootedDevice } from '../../domain/device/device.js';
import { DomainError } from '../../domain/shared/errors.js';
import { FakeCommandRunner } from '../command/fake-command-runner.js';
import { Adb } from './adb.js';
import { AndroidScreenSwiper } from './android-screen-swiper.js';

const fixture = (file: string): string => readFileSync(new URL(`./__fixtures__/${file}`, import.meta.url), 'utf8');

const swipeCapture = (kase: string) => ({
  exitCode: Number(fixture(`input-swipe.${kase}.exitcode.txt`).trim()),
  stdout: fixture(`input-swipe.${kase}.stdout.txt`),
  stderr: fixture(`input-swipe.${kase}.stderr.txt`),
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
const from = { x: 120, y: 1800 };
const to = { x: 480, y: 800 };
const swipeArgs = ['-s', 'emulator-5554', 'shell', 'input', 'swipe', '120', '1800', '480', '800', '450'];

function setup() {
  const runner = new FakeCommandRunner();
  const swiper = new AndroidScreenSwiper(new Adb(runner, { adbPath: ADB, commandTimeoutMs: TIMEOUT_MS }));
  return { runner, swiper };
}

async function rejection(promise: Promise<unknown>): Promise<unknown> {
  return promise.then(
    () => undefined,
    (error: unknown) => error,
  );
}

describe('AndroidScreenSwiper.swipe', () => {
  it('sends both points and the duration as input swipe in exactly one call', async () => {
    const { runner, swiper } = setup();
    runner.respondWith(ADB, swipeArgs, swipeCapture('success'));
    await expect(swiper.swipe(device, from, to, 450)).resolves.toBeUndefined();
    expect(runner.calls).toEqual([{ command: ADB, args: swipeArgs, timeoutMs: TIMEOUT_MS }]);
  });

  it('reports the mid-boot capture as DEVICE_NOT_BOOTED', async () => {
    const { runner, swiper } = setup();
    runner.respondWith(ADB, swipeArgs, swipeCapture('mid-boot'));
    expect(await rejection(swiper.swipe(device, from, to, 450))).toMatchObject({
      code: 'DEVICE_NOT_BOOTED',
      message: 'Device emulator-5554 has not finished booting',
      hint: 'call device_boot and wait for it to return',
    });
  });

  it('reports a Device that is not running as DEVICE_NOT_BOOTED', async () => {
    const { runner, swiper } = setup();
    runner.respondWith(ADB, swipeArgs, swipeCapture('device-not-running'));
    expect(await rejection(swiper.swipe(device, from, to, 450))).toMatchObject({
      code: 'DEVICE_NOT_BOOTED',
      message: 'Device emulator-5554 is not running',
      hint: 'call device_boot and wait for it to return',
    });
  });

  it('reports a non-zero exit no capture shows as COMMAND_FAILED', async () => {
    const { runner, swiper } = setup();
    runner.respondWith(ADB, swipeArgs, { exitCode: 1, stderr: 'something odd\n' });
    const error = await rejection(swiper.swipe(device, from, to, 450));
    expect(error).toBeInstanceOf(DomainError);
    expect((error as DomainError).code).toBe('COMMAND_FAILED');
    expect((error as DomainError).message).toBe('adb shell input swipe exited with code 1: something odd');
  });

  it('passes COMMAND_TIMEOUT from the runner through unchanged', async () => {
    const { runner, swiper } = setup();
    const timeout = new DomainError('COMMAND_TIMEOUT', 'adb timed out');
    runner.respondWithSequence(ADB, swipeArgs, [timeout]);
    expect(await rejection(swiper.swipe(device, from, to, 450))).toBe(timeout);
  });
});
