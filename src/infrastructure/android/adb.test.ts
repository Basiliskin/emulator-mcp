import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { AppId } from '../../domain/app/app-id.js';
import { AppPackageFile } from '../../domain/app/app-package-file.js';
import { DeviceId } from '../../domain/device/device-id.js';
import { Host } from '../../domain/device/remote-host.js';
import { Port } from '../../domain/device/remote-port.js';
import { DomainError } from '../../domain/shared/errors.js';
import { FakeCommandRunner } from '../command/fake-command-runner.js';
import { Adb } from './adb.js';
import { ConnectedNetworkDevices } from './connected-network-devices.js';

const fixture = (file: string): string => readFileSync(new URL(`./__fixtures__/${file}`, import.meta.url), 'utf8');

const captured = (slug: string, kase: string) => ({
  exitCode: Number(fixture(`${slug}.${kase}.exitcode.txt`).trim()),
  stdout: fixture(`${slug}.${kase}.stdout.txt`),
  stderr: fixture(`${slug}.${kase}.stderr.txt`),
});

const ADB = '/opt/sdk/platform-tools/adb';
const TIMEOUT_MS = 4_321;
const SERIAL = 'emulator-5554';
const serial = DeviceId.parse(SERIAL);
const NOT_READY_HINT = 'call device_boot and wait for it to return';

function setup() {
  const runner = new FakeCommandRunner();
  return { runner, adb: new Adb(runner, { adbPath: ADB, commandTimeoutMs: TIMEOUT_MS }) };
}

async function rejection(promise: Promise<unknown>): Promise<DomainError> {
  const thrown: unknown = await promise.then(
    () => undefined,
    (error: unknown) => error,
  );
  expect(thrown).toBeInstanceOf(DomainError);
  return thrown as DomainError;
}

describe('Adb.listEmulators', () => {
  const DEVICES = ['devices', '-l'];

  it('runs adb devices -l through the runner with the command timeout', async () => {
    const { runner, adb } = setup();
    runner.respondWith(ADB, DEVICES, { stdout: fixture('adb-devices-l.booted.txt') });
    await adb.listEmulators();
    expect(runner.calls).toEqual([{ command: ADB, args: DEVICES, timeoutMs: TIMEOUT_MS }]);
  });

  it('parses the captured listings into serials with adb own state word', async () => {
    const { runner, adb } = setup();
    runner.respondWithSequence(ADB, DEVICES, [
      { stdout: fixture('adb-devices-l.no-device.txt') },
      { stdout: fixture('adb-devices-l.booting.txt') },
      { stdout: fixture('adb-devices-l.booted.txt') },
    ]);
    expect(await adb.listEmulators()).toEqual([]);
    expect(await adb.listEmulators()).toEqual([{ serial: SERIAL, adbState: 'offline' }]);
    expect(await adb.listEmulators()).toEqual([{ serial: SERIAL, adbState: 'device' }]);
  });

  it('skips header, blank lines and daemon noise and drops non-emulator serials', async () => {
    const { runner, adb } = setup();
    runner.respondWith(ADB, DEVICES, {
      stdout:
        '* daemon not running; starting now at tcp:5037\r\n* daemon started successfully\r\nList of devices attached\r\nemulator-5554\tdevice product:x\r\nR58M12\tunauthorized usb:1\r\n\r\n',
    });
    expect(await adb.listEmulators()).toEqual([{ serial: SERIAL, adbState: 'device' }]);
  });

  it('fails with COMMAND_FAILED when adb devices exits non-zero', async () => {
    const { runner, adb } = setup();
    runner.respondWith(ADB, DEVICES, { exitCode: 1, stderr: 'boom\n' });
    const error = await rejection(adb.listEmulators());
    expect(error.code).toBe('COMMAND_FAILED');
    expect(error.message).toBe('adb devices -l exited with code 1: boom');
  });
});

describe('ADB_NOT_FOUND', () => {
  it.each([
    ['listEmulators', (adb: Adb) => adb.listEmulators(), ['devices', '-l']],
    ['shell', (adb: Adb) => adb.shell(serial, ['pm', 'path', 'x.y']), ['-s', SERIAL, 'shell', 'pm', 'path', 'x.y']],
    ['console', (adb: Adb) => adb.console(serial, ['kill']), ['-s', SERIAL, 'emu', 'kill']],
  ])('is raised with a hint by %s when adb is missing', async (_, call, args) => {
    const { runner, adb } = setup();
    runner.failNotFound(ADB, args);
    const error = await rejection(call(adb));
    expect(error.code).toBe('ADB_NOT_FOUND');
    expect(error.message).toBe(`adb was not found at "${ADB}"`);
    expect(error.hint).toBe('Install Android platform-tools or set the adb path.');
  });
});

describe('Adb.shell and Adb.console', () => {
  it('runs exact argument arrays with the command timeout', async () => {
    const { runner, adb } = setup();
    runner.respondWith(ADB, ['-s', SERIAL, 'shell', 'getprop', 'x'], { stdout: '1\n' });
    runner.respondWith(ADB, ['-s', SERIAL, 'emu', 'avd', 'name'], { stdout: 'Pixel\n' });
    await adb.shell(serial, ['getprop', 'x']);
    await adb.console(serial, ['avd', 'name']);
    expect(runner.calls).toEqual([
      { command: ADB, args: ['-s', SERIAL, 'shell', 'getprop', 'x'], timeoutMs: TIMEOUT_MS },
      { command: ADB, args: ['-s', SERIAL, 'emu', 'avd', 'name'], timeoutMs: TIMEOUT_MS },
    ]);
  });

  it('targets a network serial with -s and the AVD-name property as separate arguments', async () => {
    const { runner, adb } = setup();
    const remote = DeviceId.parse('10.0.0.5:5555');
    runner.respondWith(ADB, ['-s', '10.0.0.5:5555', 'shell', 'getprop', 'ro.boot.qemu.avd_name'], { stdout: 'Pixel\n' });
    await adb.shell(remote, ['getprop', 'ro.boot.qemu.avd_name']);
    expect(runner.calls).toEqual([
      { command: ADB, args: ['-s', '10.0.0.5:5555', 'shell', 'getprop', 'ro.boot.qemu.avd_name'], timeoutMs: TIMEOUT_MS },
    ]);
  });

  it('returns a non-zero exit unchanged for the caller to interpret', async () => {
    const { runner, adb } = setup();
    runner.respondWith(ADB, ['-s', SERIAL, 'shell', 'pm', 'path', 'a.b'], captured('pm-path', 'not-installed'));
    runner.respondWith(ADB, ['-s', SERIAL, 'emu', 'kill'], { exitCode: 1, stderr: 'adb: device offline\n' });
    expect((await adb.shell(serial, ['pm', 'path', 'a.b'])).exitCode).toBe(1);
    expect(await adb.console(serial, ['kill'])).toMatchObject({ exitCode: 1, stderr: 'adb: device offline\n' });
  });

  it.each([
    ['pm-path', ['pm', 'path', 'com.android.settings']],
    ['monkey-launch', ['monkey', '-p', 'com.android.settings']],
    ['am-force-stop', ['am', 'force-stop', 'com.android.settings']],
  ])('reads the %s device-not-running capture as DEVICE_NOT_BOOTED', async (slug, args) => {
    const { runner, adb } = setup();
    runner.respondWith(ADB, ['-s', SERIAL, 'shell', ...args], captured(slug, 'device-not-running'));
    const error = await rejection(adb.shell(serial, args));
    expect(error.code).toBe('DEVICE_NOT_BOOTED');
    expect(error.message).toBe('Device emulator-5554 is not running');
    expect(error.hint).toBe(NOT_READY_HINT);
  });

  it('matches the not-found signature against the serial passed in', async () => {
    const { runner, adb } = setup();
    runner.respondWith(ADB, ['-s', 'emulator-5556', 'shell', 'x'], captured('pm-path', 'device-not-running'));
    const output = await adb.shell(DeviceId.parse('emulator-5556'), ['x']);
    expect(output.exitCode).toBe(1);
  });

  it.each([
    ['pm-path', ['pm', 'path', 'a.b']],
    ['am-force-stop', ['am', 'force-stop', 'a.b']],
  ])('reads the %s mid-boot capture as DEVICE_NOT_BOOTED', async (slug, args) => {
    const { runner, adb } = setup();
    runner.respondWith(ADB, ['-s', SERIAL, 'shell', ...args], captured(slug, 'mid-boot'));
    const error = await rejection(adb.shell(serial, args));
    expect(error.code).toBe('DEVICE_NOT_BOOTED');
    expect(error.message).toBe('Device emulator-5554 has not finished booting');
    expect(error.hint).toBe(NOT_READY_HINT);
  });

  it.each([
    ['another exit code', { exitCode: 1, stderr: "cmd: Can't find service: package\n" }],
    ['extra stderr text', { exitCode: 20, stderr: "cmd: Can't find service: package\nerror: closed\n" }],
    ['a multi-word service name', { exitCode: 20, stderr: "cmd: Can't find service: package manager\n" }],
    ['stdout output', { exitCode: 20, stdout: 'package:/x.apk\n', stderr: "cmd: Can't find service: package\n" }],
  ])('returns a near-miss of the exit-20 signature (%s) raw', async (_, output) => {
    const { runner, adb } = setup();
    runner.respondWith(ADB, ['-s', SERIAL, 'shell', 'x'], output);
    expect(await adb.shell(serial, ['x'])).toMatchObject(output);
  });

  it('reads any other one-word service name as DEVICE_NOT_BOOTED', async () => {
    const { runner, adb } = setup();
    runner.respondWith(ADB, ['-s', SERIAL, 'shell', 'x'], {
      exitCode: 20,
      stderr: "cmd: Can't find service: window\n",
    });
    expect((await rejection(adb.shell(serial, ['x']))).code).toBe('DEVICE_NOT_BOOTED');
  });

  it('returns the monkey mid-boot capture (exit 137) raw', async () => {
    const { runner, adb } = setup();
    const output = captured('monkey-launch', 'mid-boot');
    runner.respondWith(ADB, ['-s', SERIAL, 'shell', 'monkey'], output);
    expect(await adb.shell(serial, ['monkey'])).toEqual(output);
    expect(output.exitCode).toBe(137);
  });

  it('never raises DEVICE_NOT_BOOTED from console', async () => {
    const { runner, adb } = setup();
    const notFound = captured('pm-path', 'device-not-running');
    const midBoot = captured('pm-path', 'mid-boot');
    runner.respondWithSequence(ADB, ['-s', SERIAL, 'emu', 'kill'], [notFound, midBoot]);
    expect(await adb.console(serial, ['kill'])).toEqual(notFound);
    expect(await adb.console(serial, ['kill'])).toEqual(midBoot);
  });

  it('lets COMMAND_TIMEOUT from the runner through unchanged', async () => {
    const { runner, adb } = setup();
    const timeout = new DomainError('COMMAND_TIMEOUT', 'adb did not finish');
    runner.respondWithSequence(ADB, ['-s', SERIAL, 'shell', 'x'], [timeout]);
    expect(await rejection(adb.shell(serial, ['x']))).toBe(timeout);
  });
});

describe('Adb.commandFailed', () => {
  it('builds COMMAND_FAILED with exit code and stderr and no hint', () => {
    const { adb } = setup();
    const error = adb.commandFailed('adb emu kill', { exitCode: 1, stdout: '', stderr: 'adb: device offline\n' });
    expect(error).toMatchObject({
      code: 'COMMAND_FAILED',
      message: 'adb emu kill exited with code 1: adb: device offline',
    });
    expect(error.hint).toBeUndefined();
  });
});

describe('Adb.install', () => {
  const INSTALL_TIMEOUT_MS = 35_000;
  const FILE = AppPackageFile.parse('/tmp/app.apk');
  const installSetup = (serialValue: string = SERIAL) => {
    const runner = new FakeCommandRunner();
    const adb = new Adb(runner, { adbPath: ADB, commandTimeoutMs: 7_321 });
    const args = ['-s', serialValue, 'install', '-r', FILE];
    return { runner, adb, args };
  };

  it('runs install -r with the timeout the caller passes, not the command timeout', async () => {
    const { runner, adb, args } = installSetup();
    runner.respondWith(ADB, args, { stdout: 'Success\n' });
    await adb.install(serial, FILE, INSTALL_TIMEOUT_MS);
    expect(runner.calls).toEqual([{ command: ADB, args, timeoutMs: INSTALL_TIMEOUT_MS }]);
  });

  it('raises DEVICE_NOT_BOOTED when the device is not running', async () => {
    const { runner, adb, args } = installSetup('emulator-5556');
    runner.respondWith(ADB, args, captured('adb-install', 'device-not-running'));
    const error = await rejection(adb.install(DeviceId.parse('emulator-5556'), FILE, INSTALL_TIMEOUT_MS));
    expect(error.code).toBe('DEVICE_NOT_BOOTED');
    expect(error.message).toBe('Device emulator-5556 is not running');
    expect(error.hint).toBe(NOT_READY_HINT);
  });

  it.each(['corrupt-file', 'mid-boot'])('returns the %s output raw without throwing', async (kase) => {
    const { runner, adb, args } = installSetup();
    const output = captured('adb-install', kase);
    runner.respondWith(ADB, args, output);
    expect(await adb.install(serial, FILE, INSTALL_TIMEOUT_MS)).toEqual(output);
  });

  it('raises ADB_NOT_FOUND when adb is missing', async () => {
    const { runner, adb, args } = installSetup();
    runner.failNotFound(ADB, args);
    expect((await rejection(adb.install(serial, FILE, INSTALL_TIMEOUT_MS))).code).toBe('ADB_NOT_FOUND');
  });

  it('passes COMMAND_TIMEOUT through', async () => {
    const { runner, adb, args } = installSetup();
    runner.failTimeout(ADB, args);
    expect((await rejection(adb.install(serial, FILE, INSTALL_TIMEOUT_MS))).code).toBe('COMMAND_TIMEOUT');
  });
});

describe('Adb.uninstall', () => {
  const APP = AppId.parse('com.example.testapp');
  const uninstallSetup = (serialValue: string = SERIAL) => {
    const { runner, adb } = setup();
    const args = ['-s', serialValue, 'uninstall', 'com.example.testapp'];
    return { runner, adb, args };
  };

  it('runs adb uninstall once with the default timeout', async () => {
    const { runner, adb, args } = uninstallSetup();
    runner.respondWith(ADB, args, captured('adb-uninstall', 'success'));
    await adb.uninstall(serial, APP);
    expect(runner.calls).toEqual([
      { command: ADB, args: ['-s', SERIAL, 'uninstall', 'com.example.testapp'], timeoutMs: TIMEOUT_MS },
    ]);
  });

  it('raises DEVICE_NOT_BOOTED when the device has not finished booting', async () => {
    const { runner, adb, args } = uninstallSetup();
    runner.respondWith(ADB, args, captured('adb-uninstall', 'mid-boot'));
    const error = await rejection(adb.uninstall(serial, APP));
    expect(error.code).toBe('DEVICE_NOT_BOOTED');
    expect(error.message).toBe('Device emulator-5554 has not finished booting');
    expect(error.hint).toBe(NOT_READY_HINT);
  });

  it('raises DEVICE_NOT_BOOTED when the device is not running', async () => {
    const { runner, adb, args } = uninstallSetup('emulator-5556');
    runner.respondWith(ADB, args, captured('adb-uninstall', 'device-not-running'));
    const error = await rejection(adb.uninstall(DeviceId.parse('emulator-5556'), APP));
    expect(error.code).toBe('DEVICE_NOT_BOOTED');
    expect(error.message).toBe('Device emulator-5556 is not running');
    expect(error.hint).toBe(NOT_READY_HINT);
  });

  it.each(['success', 'not-installed'])('returns the %s output raw without throwing', async (kase) => {
    const { runner, adb, args } = uninstallSetup();
    const output = captured('adb-uninstall', kase);
    runner.respondWith(ADB, args, output);
    expect(await adb.uninstall(serial, APP)).toEqual(output);
  });

  it.each([
    ['non-empty stdout', { exitCode: 20, stdout: 'Success\n', stderr: "cmd: Can't find service: package\n" }],
    ['two stderr lines', { exitCode: 20, stdout: '', stderr: "cmd: Can't find service: package\nextra\n" }],
  ])('returns exit 20 with %s raw', async (_name, output) => {
    const { runner, adb, args } = uninstallSetup();
    runner.respondWith(ADB, args, output);
    expect(await adb.uninstall(serial, APP)).toEqual(output);
  });

  it('raises ADB_NOT_FOUND when adb is missing', async () => {
    const { runner, adb, args } = uninstallSetup();
    runner.failNotFound(ADB, args);
    expect((await rejection(adb.uninstall(serial, APP))).code).toBe('ADB_NOT_FOUND');
  });

  it('passes COMMAND_TIMEOUT through', async () => {
    const { runner, adb, args } = uninstallSetup();
    runner.failTimeout(ADB, args);
    expect((await rejection(adb.uninstall(serial, APP))).code).toBe('COMMAND_TIMEOUT');
  });
});

const summary = (file: string) =>
  JSON.parse(fixture(file)) as { exitCode: number; stderr: string; stdoutBase64: string };

describe('Adb.execOut', () => {
  const SCREENCAP = ['screencap', '-p'];
  const ARGV = ['-s', SERIAL, 'exec-out', ...SCREENCAP];
  const notRunning = summary('screencap.device-not-running.summary.json');
  const offline = (
    JSON.parse(fixture('screencap.mid-boot.summary.json')) as {
      attempts: { observations: { adbListsDevice?: unknown; exitCode: number; stderr: string }[] }[];
    }
  ).attempts[0]!.observations.find((row) => row.adbListsDevice === 'offline')!;

  it('sends the exact argument array with the command timeout and returns the bytes unchanged', async () => {
    const { runner, adb } = setup();
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0xff]);
    runner.respondWithBytes(ADB, ARGV, { stdout: png });
    expect(await adb.execOut(serial, SCREENCAP)).toEqual(png);
    expect(runner.calls).toEqual([{ command: ADB, args: ARGV, timeoutMs: TIMEOUT_MS }]);
  });

  it('reads the device-not-running capture as DEVICE_NOT_BOOTED', async () => {
    const { runner, adb } = setup();
    const other = DeviceId.parse('emulator-5556');
    runner.respondWithBytes(ADB, ['-s', 'emulator-5556', 'exec-out', ...SCREENCAP], {
      exitCode: notRunning.exitCode,
      stderr: notRunning.stderr,
    });
    const error = await rejection(adb.execOut(other, SCREENCAP));
    expect(error.code).toBe('DEVICE_NOT_BOOTED');
    expect(error.message).toBe('Device emulator-5556 is not running');
    expect(error.hint).toBe(NOT_READY_HINT);
  });

  it('reads the mid-boot offline capture as DEVICE_NOT_BOOTED', async () => {
    const { runner, adb } = setup();
    runner.respondWithBytes(ADB, ARGV, { exitCode: offline.exitCode, stderr: offline.stderr });
    const error = await rejection(adb.execOut(serial, SCREENCAP));
    expect(error.code).toBe('DEVICE_NOT_BOOTED');
    expect(error.message).toBe('Device emulator-5554 has not finished booting');
    expect(error.hint).toBe(NOT_READY_HINT);
  });

  it('matches the not-found line against the serial passed in', async () => {
    const { runner, adb } = setup();
    runner.respondWithBytes(ADB, ARGV, { exitCode: notRunning.exitCode, stderr: notRunning.stderr });
    expect((await rejection(adb.execOut(serial, SCREENCAP))).code).toBe('COMMAND_FAILED');
  });

  it('raises COMMAND_FAILED for any other non-zero exit without the raw bytes', async () => {
    const { runner, adb } = setup();
    runner.respondWithBytes(ADB, ARGV, {
      exitCode: 1,
      stdout: new TextEncoder().encode('SECRET-BYTES'),
      stderr: 'screencap: boom\n',
    });
    const error = await rejection(adb.execOut(serial, SCREENCAP));
    expect(error.code).toBe('COMMAND_FAILED');
    expect(error.message).toBe('adb exec-out screencap -p exited with code 1: screencap: boom (stdout 12 bytes)');
    expect(error.message).not.toContain('SECRET');
  });

  it('raises ADB_NOT_FOUND when adb is missing', async () => {
    const { runner, adb } = setup();
    runner.failNotFound(ADB, ARGV);
    expect((await rejection(adb.execOut(serial, SCREENCAP))).code).toBe('ADB_NOT_FOUND');
  });

  it('passes COMMAND_TIMEOUT through', async () => {
    const { runner, adb } = setup();
    runner.failTimeout(ADB, ARGV);
    expect((await rejection(adb.execOut(serial, SCREENCAP))).code).toBe('COMMAND_TIMEOUT');
  });
});

// Fixtures below are unproven, hand-written, no real capture of adb connect output.
const CONNECT_OK = { stdout: 'connected to 10.0.0.5:5555\n' };
const CONNECT_ALREADY = { stdout: 'already connected to 10.0.0.5:5555\n' };
const CONNECT_REFUSED = { stdout: 'failed to connect to 10.0.0.5:5555\n' };
const LISTED = 'List of devices attached\n10.0.0.5:5555\tdevice product:x\n';
const host = Host.parse('10.0.0.5');
const port = Port.parse(5555);

describe('Adb.connect', () => {
  const CONNECT = ['connect', '10.0.0.5:5555'];
  const DEVICES = ['devices', '-l'];

  it('runs adb connect as an argument array and returns the listed serial', async () => {
    const { runner, adb } = setup();
    runner.respondWith(ADB, CONNECT, CONNECT_OK).respondWith(ADB, DEVICES, { stdout: LISTED });
    expect(await adb.connect(host, port)).toEqual({ serial: '10.0.0.5:5555', adbState: 'device' });
    expect(runner.calls).toEqual([
      { command: ADB, args: CONNECT, timeoutMs: TIMEOUT_MS },
      { command: ADB, args: DEVICES, timeoutMs: TIMEOUT_MS },
    ]);
  });

  it('succeeds on an already connected answer', async () => {
    const { runner, adb } = setup();
    runner.respondWith(ADB, CONNECT, CONNECT_ALREADY).respondWith(ADB, DEVICES, { stdout: LISTED });
    expect((await adb.connect(host, port)).adbState).toBe('device');
  });

  it('trusts the listing over odd connect output', async () => {
    const { runner, adb } = setup();
    runner.respondWith(ADB, CONNECT, CONNECT_REFUSED).respondWith(ADB, DEVICES, { stdout: LISTED });
    expect((await adb.connect(host, port)).serial).toBe('10.0.0.5:5555');
  });

  it('fails with DEVICE_UNREACHABLE when connect says connected but the listing lacks the serial', async () => {
    const { runner, adb } = setup();
    runner.respondWith(ADB, CONNECT, CONNECT_OK).respondWith(ADB, DEVICES, { stdout: 'List of devices attached\n\n' });
    const error = await rejection(adb.connect(host, port));
    expect(error.code).toBe('DEVICE_UNREACHABLE');
    expect(error.hint).not.toBe('');
  });

  it('fails with DEVICE_UNREACHABLE when the serial is listed offline', async () => {
    const { runner, adb } = setup();
    runner
      .respondWith(ADB, CONNECT, CONNECT_OK)
      .respondWith(ADB, DEVICES, { stdout: 'List of devices attached\n10.0.0.5:5555\toffline\n' });
    expect((await rejection(adb.connect(host, port))).code).toBe('DEVICE_UNREACHABLE');
  });

  it('lets a timeout through as COMMAND_TIMEOUT, distinct from unreachable', async () => {
    const { runner, adb } = setup();
    runner.failTimeout(ADB, CONNECT);
    expect((await rejection(adb.connect(host, port))).code).toBe('COMMAND_TIMEOUT');
  });

  it('raises ADB_NOT_FOUND when adb is missing', async () => {
    const { runner, adb } = setup();
    runner.failNotFound(ADB, CONNECT);
    expect((await rejection(adb.connect(host, port))).code).toBe('ADB_NOT_FOUND');
  });
});

describe('Adb.listEmulators with connected network devices', () => {
  it('surfaces emulators and registered network serials only', async () => {
    const runner = new FakeCommandRunner();
    const connected = new ConnectedNetworkDevices();
    connected.add(DeviceId.parse('10.0.0.5:5555'));
    const adb = new Adb(runner, { adbPath: ADB, commandTimeoutMs: TIMEOUT_MS }, connected);
    runner.respondWith(ADB, ['devices', '-l'], {
      stdout:
        'List of devices attached\nemulator-5554\tdevice\n10.0.0.5:5555\tdevice\n10.0.0.6:5555\tdevice\nR58M123ABC\tdevice usb:1\n',
    });
    expect((await adb.listEmulators()).map((row) => row.serial)).toEqual(['emulator-5554', '10.0.0.5:5555']);
  });
});
