import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DeviceId } from '../../domain/device/device-id.js';
import type { BootedDevice } from '../../domain/device/device.js';
import { DomainError } from '../../domain/shared/errors.js';
import { FakeCommandRunner } from '../command/fake-command-runner.js';
import { Adb } from './adb.js';
import { AndroidUiTreeReader } from './android-ui-tree-reader.js';

const fixtureBytes = (file: string): Uint8Array => new Uint8Array(readFileSync(new URL(`./__fixtures__/${file}`, import.meta.url)));
const fixture = (file: string): string => readFileSync(new URL(`./__fixtures__/${file}`, import.meta.url), 'utf8');

const dumpCapture = (kase: string) => ({
  exitCode: Number(fixture(`uiautomator-dump.${kase}.exitcode.txt`).trim()),
  stdout: fixture(`uiautomator-dump.${kase}.stdout.txt`),
  stderr: fixture(`uiautomator-dump.${kase}.stderr.txt`),
});

const catCapture = (kase: string) => ({
  exitCode: Number(fixture(`uiautomator-cat.${kase}.exitcode.txt`).trim()),
  stdout: fixtureBytes(`uiautomator-cat.${kase}.stdout.txt`),
  stderr: fixture(`uiautomator-cat.${kase}.stderr.txt`),
});

const ADB = '/opt/sdk/platform-tools/adb';
const TIMEOUT_MS = 7_321;
const FILE = '/sdcard/emulator-mcp-ui-dump.xml';
const device: BootedDevice = {
  platform: 'android',
  type: 'emulator',
  name: DeviceId.parse('Pixel_9'),
  address: DeviceId.parse('emulator-5554'),
  state: 'booted',
};
const removeArgs = ['-s', 'emulator-5554', 'shell', 'rm', '-f', FILE];
const dumpArgs = ['-s', 'emulator-5554', 'shell', 'uiautomator', 'dump', FILE];
const catArgs = ['-s', 'emulator-5554', 'exec-out', 'cat', FILE];
const call = (args: string[]) => ({ command: ADB, args, timeoutMs: TIMEOUT_MS });
const HINT = 'try again';
const NOT_READY_HINT = 'call device_boot and wait for it to return';

function setup() {
  const runner = new FakeCommandRunner();
  runner.respondWith(ADB, removeArgs, {});
  const reader = new AndroidUiTreeReader(new Adb(runner, { adbPath: ADB, commandTimeoutMs: TIMEOUT_MS }));
  return { runner, reader };
}

async function rejection(promise: Promise<unknown>): Promise<unknown> {
  return promise.then(
    () => undefined,
    (error: unknown) => error,
  );
}

describe('AndroidUiTreeReader.read', () => {
  it('removes the old file, dumps, then reads it back, with the exact commands', async () => {
    const { runner, reader } = setup();
    runner.respondWith(ADB, dumpArgs, dumpCapture('success-tap-target'));
    runner.respondWithBytes(ADB, catArgs, catCapture('success-tap-target'));

    const tree = await reader.read(device);

    expect(runner.calls).toEqual([call(removeArgs), call(dumpArgs), call(catArgs)]);
    expect(tree.screenSize).toEqual({ width: 1080, height: 2400 });
    expect(tree.elements).toHaveLength(21);
    expect(tree.elements).toContainEqual({
      bounds: { left: 0, top: 210, right: 420, bottom: 336 },
      text: 'Tap me',
      type: 'android.widget.Button',
      id: expect.any(String) as string,
      focused: false,
      password: false,
    });
  });

  it('returns the Settings capture with a non-empty id', async () => {
    const { runner, reader } = setup();
    runner.respondWith(ADB, dumpArgs, dumpCapture('success-settings'));
    runner.respondWithBytes(ADB, catArgs, catCapture('success-settings'));

    const tree = await reader.read(device);

    expect(tree.screenSize).toEqual({ width: 1080, height: 2400 });
    expect(tree.elements).toHaveLength(78);
    expect(tree.elements.some((element) => element.id !== '')).toBe(true);
  });

  it('reports a Device that is not running as DEVICE_NOT_BOOTED on the first step', async () => {
    const { runner, reader } = setup();
    const recordedSerial = DeviceId.parse('emulator-5556');
    const removeRecorded = ['-s', recordedSerial, 'shell', 'rm', '-f', FILE];
    runner.respondWith(ADB, removeRecorded, dumpCapture('device-not-running'));
    expect(await rejection(reader.read({ ...device, address: recordedSerial }))).toMatchObject({
      code: 'DEVICE_NOT_BOOTED',
      message: 'Device emulator-5556 is not running',
      hint: NOT_READY_HINT,
    });
    expect(runner.calls).toEqual([call(removeRecorded)]);
  });

  it('reports the mid-boot device offline capture as DEVICE_NOT_BOOTED', async () => {
    const { runner, reader } = setup();
    runner.respondWith(ADB, removeArgs, dumpCapture('mid-boot'));
    expect(await rejection(reader.read(device))).toMatchObject({
      code: 'DEVICE_NOT_BOOTED',
      message: 'Device emulator-5554 has not finished booting',
      hint: NOT_READY_HINT,
    });
    expect(runner.calls).toEqual([call(removeArgs)]);
  });

  it('reports device offline on the dump step as DEVICE_NOT_BOOTED and never reads the file', async () => {
    const { runner, reader } = setup();
    runner.respondWith(ADB, dumpArgs, dumpCapture('mid-boot'));
    expect(await rejection(reader.read(device))).toMatchObject({ code: 'DEVICE_NOT_BOOTED', hint: NOT_READY_HINT });
    expect(runner.calls).toEqual([call(removeArgs), call(dumpArgs)]);
  });

  it('reports a killed dump step as UI_DUMP_FAILED and never reads the file', async () => {
    const { runner, reader } = setup();
    runner.respondWith(ADB, dumpArgs, dumpCapture('mid-boot-dump-killed'));
    expect(await rejection(reader.read(device))).toMatchObject({
      code: 'UI_DUMP_FAILED',
      message: 'The device could not dump the screen',
      hint: HINT,
    });
    expect(runner.calls).toEqual([call(removeArgs), call(dumpArgs)]);
  });

  it('reports a missing device file as UI_DUMP_FAILED', async () => {
    const { runner, reader } = setup();
    runner.respondWith(ADB, dumpArgs, dumpCapture('mid-boot-dump-unwritten'));
    runner.respondWithBytes(ADB, catArgs, catCapture('missing-file'));
    expect(await rejection(reader.read(device))).toMatchObject({
      code: 'UI_DUMP_FAILED',
      message: 'The device did not return a UI tree',
      hint: HINT,
    });
    expect(runner.calls).toHaveLength(3);
  });

  it('reports empty output as UI_DUMP_FAILED', async () => {
    const { runner, reader } = setup();
    runner.respondWith(ADB, dumpArgs, dumpCapture('success-tap-target'));
    runner.respondWithBytes(ADB, catArgs, catCapture('mid-boot-dump-killed'));
    expect(await rejection(reader.read(device))).toMatchObject({ code: 'UI_DUMP_FAILED', hint: HINT });
  });

  it('never leaks device output into the message or hint', async () => {
    const { runner, reader } = setup();
    const marker = 'SECRET-SCREEN-TEXT';
    runner.respondWith(ADB, dumpArgs, { exitCode: 0, stdout: `${marker}\n`, stderr: marker });
    runner.respondWithBytes(ADB, catArgs, { stdout: new TextEncoder().encode(`<synthetic>${marker}`), stderr: marker });
    const error = (await rejection(reader.read(device))) as DomainError;
    expect(error.code).toBe('UI_DUMP_FAILED');
    expect(`${error.message} ${error.hint}`).not.toContain(marker);
  });

  it('never leaks the dump step stderr into the message or hint', async () => {
    const { runner, reader } = setup();
    const marker = 'SECRET-STDERR-TEXT';
    runner.respondWith(ADB, dumpArgs, { exitCode: 2, stdout: marker, stderr: marker });
    const error = (await rejection(reader.read(device))) as DomainError;
    expect(error.code).toBe('UI_DUMP_FAILED');
    expect(`${error.message} ${error.hint}`).not.toContain(marker);
  });

  it.each([
    ['remove', 'remove'],
    ['dump', 'dump'],
    ['cat', 'cat'],
  ])('passes COMMAND_TIMEOUT through from the %s step', async (step) => {
    const { runner, reader } = setup();
    runner.respondWith(ADB, dumpArgs, dumpCapture('success-tap-target'));
    if (step !== 'cat') runner.respondWithBytes(ADB, catArgs, catCapture('success-tap-target'));
    const args = step === 'remove' ? removeArgs : step === 'dump' ? dumpArgs : catArgs;
    runner.failTimeout(ADB, args);
    expect(await rejection(reader.read(device))).toMatchObject({ code: 'COMMAND_TIMEOUT' });
  });
});
