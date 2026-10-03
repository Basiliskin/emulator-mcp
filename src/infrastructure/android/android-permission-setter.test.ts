import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { AppId } from '../../domain/app/app-id.js';
import { DeviceId } from '../../domain/device/device-id.js';
import type { BootedDevice, Device } from '../../domain/device/device.js';
import type { DeviceCatalog } from '../../domain/device/device-catalog.js';
import type { PermissionAction } from '../../domain/permission/permission-action.js';
import { PermissionName } from '../../domain/permission/permission-name.js';
import { DomainError } from '../../domain/shared/errors.js';
import { SetPermission } from '../../application/set-permission.js';
import { FakeCommandRunner } from '../command/fake-command-runner.js';
import { Adb } from './adb.js';
import { AndroidPermissionSetter } from './android-permission-setter.js';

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
const app = AppId.parse('com.example.testapp.permission');
const permission = PermissionName.parse('android.permission.CAMERA');
const pm = (action: PermissionAction) => ['-s', 'emulator-5554', 'shell', 'pm', action, app, permission];

function setup() {
  const runner = new FakeCommandRunner();
  const setter = new AndroidPermissionSetter(new Adb(runner, { adbPath: ADB, commandTimeoutMs: TIMEOUT_MS }));
  return { runner, setter };
}

async function rejection(promise: Promise<unknown>): Promise<unknown> {
  return promise.then(
    () => undefined,
    (error: unknown) => error,
  );
}

const ACTIONS: readonly PermissionAction[] = ['grant', 'revoke'];

describe.each(ACTIONS)('AndroidPermissionSetter.set (%s)', (action) => {
  const command = `pm-${action}`;

  it.each(['success', 'variant-success', 'not-declared'])('sends one call and resolves on the %s capture', async (kase) => {
    const { runner, setter } = setup();
    runner.respondWith(ADB, pm(action), capture(command, kase));
    await expect(setter.set(device, app, permission, action)).resolves.toBeUndefined();
    expect(runner.calls).toEqual([{ command: ADB, args: pm(action), timeoutMs: TIMEOUT_MS }]);
  });

  it(`resolves on the ${action === 'grant' ? 'already-granted' : 'not-granted'} capture`, async () => {
    const { runner, setter } = setup();
    runner.respondWith(ADB, pm(action), capture(command, action === 'grant' ? 'already-granted' : 'not-granted'));
    await expect(setter.set(device, app, permission, action)).resolves.toBeUndefined();
  });

  it('reports the unknown-package capture as APP_NOT_INSTALLED', async () => {
    const { runner, setter } = setup();
    runner.respondWith(ADB, pm(action), capture(command, 'unknown-package'));
    expect(await rejection(setter.set(device, app, permission, action))).toMatchObject({
      code: 'APP_NOT_INSTALLED',
      message: 'App com.example.testapp.permission is not installed on emulator-5554',
      hint: 'Install it with app_install, or check with app_info.',
    });
  });

  it('reports the unknown-permission capture as a short INVALID_ARGUMENT without the stack trace', async () => {
    const { runner, setter } = setup();
    runner.respondWith(ADB, pm(action), capture(command, 'unknown-permission'));
    const error = (await rejection(setter.set(device, app, permission, action))) as DomainError;
    expect(error).toBeInstanceOf(DomainError);
    expect(error.code).toBe('INVALID_ARGUMENT');
    expect(error.message).toBe('Unknown permission: android.permission.CAMERA');
    expect(error.hint).toBe('Use a fully qualified permission name the device knows, e.g. android.permission.CAMERA.');
    expect(error.message).not.toMatch(/\t|at /);
  });

  it('reports the not-changeable capture as a one-line COMMAND_FAILED', async () => {
    const { runner, setter } = setup();
    runner.respondWith(ADB, pm(action), capture(command, 'not-changeable'));
    const error = (await rejection(setter.set(device, app, permission, action))) as DomainError;
    expect(error.code).toBe('COMMAND_FAILED');
    expect(error.message).toBe(`adb shell pm ${action} exited with code 255: Exception occurred while executing '${action}':`);
  });

  it('reports the mid-boot capture as DEVICE_NOT_BOOTED', async () => {
    const { runner, setter } = setup();
    runner.respondWith(ADB, pm(action), capture(command, 'mid-boot'));
    expect(await rejection(setter.set(device, app, permission, action))).toMatchObject({
      code: 'DEVICE_NOT_BOOTED',
      message: 'Device emulator-5554 has not finished booting',
      hint: 'call device_boot and wait for it to return',
    });
  });

  it('reports a Device that is not running as DEVICE_NOT_BOOTED', async () => {
    const { runner, setter } = setup();
    runner.respondWith(ADB, pm(action), capture(command, 'device-not-running'));
    expect(await rejection(setter.set(device, app, permission, action))).toMatchObject({
      code: 'DEVICE_NOT_BOOTED',
      message: 'Device emulator-5554 is not running',
      hint: 'call device_boot and wait for it to return',
    });
  });

  it('reports a non-zero exit no capture shows as COMMAND_FAILED with the first stderr line', async () => {
    const { runner, setter } = setup();
    runner.respondWith(ADB, pm(action), { exitCode: 1, stderr: '\nsomething odd\n\tat com.example.Frame(Frame.kt:1)\n' });
    const error = (await rejection(setter.set(device, app, permission, action))) as DomainError;
    expect(error.code).toBe('COMMAND_FAILED');
    expect(error.message).toBe(`adb shell pm ${action} exited with code 1: something odd`);
  });

  it('falls back to stdout, caps the line at 200 characters, and omits the colon when both streams are empty', async () => {
    const { runner, setter } = setup();
    runner.respondWithSequence(ADB, pm(action), [
      { exitCode: 2, stdout: `${'x'.repeat(300)}\n` },
      { exitCode: 3 },
    ]);
    expect(((await rejection(setter.set(device, app, permission, action))) as DomainError).message).toBe(
      `adb shell pm ${action} exited with code 2: ${'x'.repeat(200)}`,
    );
    expect(((await rejection(setter.set(device, app, permission, action))) as DomainError).message).toBe(
      `adb shell pm ${action} exited with code 3`,
    );
  });

  it('passes COMMAND_TIMEOUT from the runner through unchanged', async () => {
    const { runner, setter } = setup();
    const timeout = new DomainError('COMMAND_TIMEOUT', 'adb timed out');
    runner.respondWithSequence(ADB, pm(action), [timeout]);
    expect(await rejection(setter.set(device, app, permission, action))).toBe(timeout);
  });
});

interface ProbeCase {
  readonly case: string;
  readonly argv: readonly string[];
}

const probeCases = (JSON.parse(fixture('pm-grant-quoting-probe.json')) as { cases: ProbeCase[] }).cases;

describe('SetPermission over AndroidPermissionSetter and the quoting probe', () => {
  const catalog: DeviceCatalog = { listDevices: () => Promise.resolve([device satisfies Device]) };

  it('has the 23 recorded cases', () => {
    expect(probeCases).toHaveLength(23);
  });

  it.each(probeCases.map((kase) => [kase.case, kase.argv.at(-1) ?? ''] as const))(
    'rejects the %s permission before any command runs',
    async (_case, raw) => {
      const { runner, setter } = setup();
      const error = await rejection(
        new SetPermission([catalog], setter).execute({ device: 'emulator-5554', appId: app, permission: raw, action: 'grant' }),
      );
      expect(error).toMatchObject({ code: 'INVALID_ARGUMENT' });
      expect(runner.calls).toEqual([]);
    },
  );

  it('control: android.permission.CAMERA makes exactly one runner call', async () => {
    const { runner, setter } = setup();
    runner.respondWith(ADB, pm('grant'), capture('pm-grant', 'variant-success'));
    await new SetPermission([catalog], setter).execute({
      device: 'emulator-5554',
      appId: app,
      permission: 'android.permission.CAMERA',
      action: 'grant',
    });
    expect(runner.calls).toEqual([{ command: ADB, args: pm('grant'), timeoutMs: TIMEOUT_MS }]);
  });
});
