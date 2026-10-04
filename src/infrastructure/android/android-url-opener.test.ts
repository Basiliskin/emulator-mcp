import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DeviceId } from '../../domain/device/device-id.js';
import type { BootedDevice } from '../../domain/device/device.js';
import type { DomainError } from '../../domain/shared/errors.js';
import { Url } from '../../domain/url/url.js';
import { FakeCommandRunner } from '../command/fake-command-runner.js';
import { Adb } from './adb.js';
import { AndroidUrlOpener } from './android-url-opener.js';

const fixture = (file: string): string => readFileSync(new URL(`./__fixtures__/${file}`, import.meta.url), 'utf8');

const capture = (command: string, kase: string) => ({
  exitCode: Number(fixture(`${command}.${kase}.exitcode.txt`).trim()),
  stdout: fixture(`${command}.${kase}.stdout.txt`),
  stderr: fixture(`${command}.${kase}.stderr.txt`),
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
const view = (argument: string) => ['-s', 'emulator-5554', 'shell', 'am', 'start', '-a', 'android.intent.action.VIEW', '-d', argument];

function setup() {
  const runner = new FakeCommandRunner();
  const opener = new AndroidUrlOpener(new Adb(runner, { adbPath: ADB, commandTimeoutMs: TIMEOUT_MS }));
  return { runner, opener };
}

async function rejection(promise: Promise<unknown>): Promise<unknown> {
  return promise.then(
    () => undefined,
    (error: unknown) => error,
  );
}

describe('AndroidUrlOpener.open', () => {
  it('sends one call with the URL single-quoted as the -d argument and resolves on the success capture', async () => {
    const { runner, opener } = setup();
    runner.respondWith(ADB, view("'https://example.com/'"), capture('am-start-view', 'success'));
    await expect(opener.open(device, Url.parse('https://example.com/'))).resolves.toBeUndefined();
    expect(runner.calls).toEqual([{ command: ADB, args: view("'https://example.com/'"), timeoutMs: TIMEOUT_MS }]);
  });

  it.each([
    ['a query and a fragment', 'https://example.com/a?b=1&c=2#d', "'https://example.com/a?b=1&c=2#d'"],
    ['a semicolon and a space', 'https://e.com/a;b c', "'https://e.com/a;b c'"],
    ['a dollar substitution', 'https://e.com/$(id)', "'https://e.com/$(id)'"],
    ['a backtick', 'https://e.com/`id`', "'https://e.com/`id`'"],
    ['a percent', 'https://e.com/100%', "'https://e.com/100%'"],
    ['a single quote', "https://e.com/it's", "'https://e.com/it'\\''s'"],
    ['two single quotes in a row', "https://e.com/''", "'https://e.com/'\\'''\\'''"],
  ])('keeps %s inside one single-escaped element', async (_name, raw, argument) => {
    const { runner, opener } = setup();
    runner.respondWith(ADB, view(argument), {});
    await rejection(opener.open(device, Url.parse(raw)));
    expect(runner.calls.map((call) => call.args)).toEqual([view(argument)]);
  });

  it('reports the no-handler capture as URL_NOT_HANDLED', async () => {
    const { runner, opener } = setup();
    runner.respondWith(ADB, view("'nosuchscheme://x/'"), capture('am-start-view', 'no-handler'));
    const error = (await rejection(opener.open(device, Url.parse('nosuchscheme://x/')))) as DomainError;
    expect(error.code).toBe('URL_NOT_HANDLED');
    expect(error.hint).toBeDefined();
  });

  it('reports an unrecognised result as a one-line COMMAND_FAILED', async () => {
    const { runner, opener } = setup();
    runner.respondWith(ADB, view("'https://e.com/'"), { exitCode: 255, stderr: `\n\tat com.example.Frame(Frame.kt:1)\n${'x'.repeat(300)}\n` });
    expect(await rejection(opener.open(device, Url.parse('https://e.com/')))).toMatchObject({
      code: 'COMMAND_FAILED',
      message: `adb shell am start exited with code 255: ${'x'.repeat(200)}`,
    });
  });

  it('omits the colon when both streams are empty', async () => {
    const { runner, opener } = setup();
    runner.respondWith(ADB, view("'https://e.com/'"), { exitCode: 3 });
    expect(await rejection(opener.open(device, Url.parse('https://e.com/')))).toMatchObject({
      code: 'COMMAND_FAILED',
      message: 'adb shell am start exited with code 3',
    });
  });

  it('reports the mid-boot capture as DEVICE_NOT_BOOTED', async () => {
    const { runner, opener } = setup();
    runner.respondWith(ADB, view("'https://e.com/'"), capture('am-start-view', 'mid-boot'));
    expect(await rejection(opener.open(device, Url.parse('https://e.com/')))).toMatchObject({
      code: 'DEVICE_NOT_BOOTED',
      message: 'Device emulator-5554 has not finished booting',
    });
  });

  it('reports a Device that is not running as DEVICE_NOT_BOOTED', async () => {
    const { runner, opener } = setup();
    runner.respondWith(ADB, view("'https://e.com/'"), capture('am-start-view', 'device-not-running'));
    expect(await rejection(opener.open(device, Url.parse('https://e.com/')))).toMatchObject({
      code: 'DEVICE_NOT_BOOTED',
      message: 'Device emulator-5554 is not running',
    });
  });

  it('passes COMMAND_TIMEOUT from the runner through with the configured timeout', async () => {
    const { runner, opener } = setup();
    runner.failTimeout(ADB, view("'https://e.com/'"));
    expect(await rejection(opener.open(device, Url.parse('https://e.com/')))).toMatchObject({ code: 'COMMAND_TIMEOUT' });
    expect(runner.calls).toEqual([{ command: ADB, args: view("'https://e.com/'"), timeoutMs: TIMEOUT_MS }]);
  });
});
