import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DomainError } from '../../domain/shared/errors.js';
import { FakeCommandRunner } from '../command/fake-command-runner.js';
import { parseAdbDevices, parseAvdList, parseAvdName } from './adb-devices-parser.js';
import { AndroidDeviceCatalog } from './android-device-catalog.js';

const fixture = (name: string): string =>
  readFileSync(new URL(`./__fixtures__/${name}`, import.meta.url), 'utf8');

const config = { adbPath: 'adb', emulatorPath: 'emulator', commandTimeoutMs: 1234 };
const AVD = 'Medium_Phone_API_36.1';
const SERIAL = 'emulator-5554';

const scenario = (devicesFixture: string, avdList = fixture('emulator-list-avds.txt')) => {
  const runner = new FakeCommandRunner()
    .respondWith('adb', ['devices', '-l'], { stdout: fixture(devicesFixture) })
    .respondWith('emulator', ['-list-avds'], { stdout: avdList })
    .respondWith('adb', ['-s', SERIAL, 'emu', 'avd', 'name'], { stdout: fixture('adb-emu-avd-name.txt') });
  return { runner, catalog: new AndroidDeviceCatalog(runner, config) };
};

describe('parsers', () => {
  it('skips header, blank lines and daemon noise', () => {
    const stdout =
      '* daemon not running; starting now at tcp:5037\r\n* daemon started successfully\r\nList of devices attached\r\nemulator-5554\tdevice product:x\r\nR58M12\tunauthorized usb:1\r\n\r\n';
    expect(parseAdbDevices(stdout)).toEqual([
      { serial: 'emulator-5554', adbState: 'device' },
      { serial: 'R58M12', adbState: 'unauthorized' },
    ]);
  });

  it('parses the captured adb outputs', () => {
    expect(parseAdbDevices(fixture('adb-devices-l.no-device.txt'))).toEqual([]);
    expect(parseAdbDevices(fixture('adb-devices-l.booting.txt'))).toEqual([{ serial: SERIAL, adbState: 'offline' }]);
    expect(parseAdbDevices(fixture('adb-devices-l.booted.txt'))).toEqual([{ serial: SERIAL, adbState: 'device' }]);
  });

  it('takes the AVD name from the first line, without CR or the OK line', () => {
    expect(fixture('adb-emu-avd-name.txt')).toContain('\r\nOK');
    expect(parseAvdName(fixture('adb-emu-avd-name.txt'))).toBe(AVD);
    expect(parseAvdName('')).toBeUndefined();
    expect(parseAvdName('OK\r\n')).toBeUndefined();
  });

  it('ignores INFO and warning lines in the AVD list', () => {
    expect(parseAvdList(`INFO    | Storing crashdata in: /tmp\r\nPixel_8\r\n${AVD}\r\n\r\n`)).toEqual(['Pixel_8', AVD]);
    expect(parseAvdList(fixture('emulator-list-avds.txt'))).toEqual([AVD]);
  });
});

describe('AndroidDeviceCatalog', () => {
  it('lists the shut-down AVD when nothing is running', async () => {
    const { catalog, runner } = scenario('adb-devices-l.no-device.txt');
    expect(await catalog.listDevices()).toEqual([
      { id: AVD, platform: 'android', name: AVD, state: 'shutdown', type: 'emulator' },
    ]);
    expect(runner.calls).toEqual([
      { command: 'adb', args: ['devices', '-l'], timeoutMs: 1234 },
      { command: 'emulator', args: ['-list-avds'], timeoutMs: 1234 },
    ]);
  });

  it('lists a booted emulator once, not again as shutdown', async () => {
    const { catalog, runner } = scenario('adb-devices-l.booted.txt');
    expect(await catalog.listDevices()).toEqual([
      { id: SERIAL, platform: 'android', name: AVD, state: 'booted', type: 'emulator' },
    ]);
    expect(runner.calls).toEqual([
      { command: 'adb', args: ['devices', '-l'], timeoutMs: 1234 },
      { command: 'adb', args: ['-s', SERIAL, 'emu', 'avd', 'name'], timeoutMs: 1234 },
      { command: 'emulator', args: ['-list-avds'], timeoutMs: 1234 },
    ]);
  });

  it('reports an offline emulator as offline', async () => {
    const { catalog } = scenario('adb-devices-l.booting.txt');
    expect(await catalog.listDevices()).toEqual([
      { id: SERIAL, platform: 'android', name: AVD, state: 'offline', type: 'emulator' },
    ]);
  });

  it('keeps the same name across boot while the id changes', async () => {
    const [before] = await scenario('adb-devices-l.no-device.txt').catalog.listDevices();
    const [after] = await scenario('adb-devices-l.booted.txt').catalog.listDevices();
    expect(before?.id).toBe(AVD);
    expect(after?.id).toBe(SERIAL);
    expect(before?.name).toBe(after?.name);
  });

  it('lists a second AVD as shutdown while only one runs, and skips non-emulator serials', async () => {
    const runner = new FakeCommandRunner()
      .respondWith('adb', ['devices', '-l'], {
        stdout: `${fixture('adb-devices-l.booted.txt')}R58M12ABCDE        device usb:1-1\n`,
      })
      .respondWith('emulator', ['-list-avds'], { stdout: `${AVD}\r\nPixel_8\r\n` })
      .respondWith('adb', ['-s', SERIAL, 'emu', 'avd', 'name'], { stdout: fixture('adb-emu-avd-name.txt') });
    const devices = await new AndroidDeviceCatalog(runner, config).listDevices();
    expect(devices.map((d) => [d.id, d.name, d.state])).toEqual([
      [SERIAL, AVD, 'booted'],
      ['Pixel_8', 'Pixel_8', 'shutdown'],
    ]);
  });

  it('falls back to the serial as name when the AVD name cannot be read', async () => {
    const runner = new FakeCommandRunner()
      .respondWith('adb', ['devices', '-l'], { stdout: fixture('adb-devices-l.booted.txt') })
      .respondWith('emulator', ['-list-avds'], { stdout: '' })
      .respondWith('adb', ['-s', SERIAL, 'emu', 'avd', 'name'], { exitCode: 1, stdout: '' });
    const devices = await new AndroidDeviceCatalog(runner, config).listDevices();
    expect(devices.map((d) => [d.id, d.name])).toEqual([[SERIAL, SERIAL]]);
  });

  it('falls back to the serial when the name lookup times out', async () => {
    const runner = new FakeCommandRunner()
      .respondWith('adb', ['devices', '-l'], { stdout: fixture('adb-devices-l.booted.txt') })
      .respondWith('emulator', ['-list-avds'], { stdout: '' })
      .failTimeout('adb', ['-s', SERIAL, 'emu', 'avd', 'name']);
    const devices = await new AndroidDeviceCatalog(runner, config).listDevices();
    expect(devices.map((d) => d.name)).toEqual([SERIAL]);
  });

  it('maps a missing adb to ADB_NOT_FOUND with a hint', async () => {
    const runner = new FakeCommandRunner().failNotFound('adb', ['devices', '-l']);
    const error = await new AndroidDeviceCatalog(runner, config).listDevices().catch((e: unknown) => e);
    expect(error).toBeInstanceOf(DomainError);
    expect(error).toMatchObject({ code: 'ADB_NOT_FOUND', hint: expect.stringContaining('platform-tools') as string });
  });

  it('still returns running devices when the emulator binary is missing', async () => {
    const runner = new FakeCommandRunner()
      .respondWith('adb', ['devices', '-l'], { stdout: fixture('adb-devices-l.booted.txt') })
      .respondWith('adb', ['-s', SERIAL, 'emu', 'avd', 'name'], { stdout: fixture('adb-emu-avd-name.txt') })
      .failNotFound('emulator', ['-list-avds']);
    const devices = await new AndroidDeviceCatalog(runner, config).listDevices();
    expect(devices.map((d) => d.id)).toEqual([SERIAL]);
  });

  it('fails with COMMAND_FAILED when adb devices exits non-zero', async () => {
    const runner = new FakeCommandRunner().respondWith('adb', ['devices', '-l'], { exitCode: 1, stderr: 'boom' });
    await expect(new AndroidDeviceCatalog(runner, config).listDevices()).rejects.toMatchObject({
      code: 'COMMAND_FAILED',
    });
  });

  it('propagates COMMAND_TIMEOUT from adb devices', async () => {
    const runner = new FakeCommandRunner().failTimeout('adb', ['devices', '-l']);
    await expect(new AndroidDeviceCatalog(runner, config).listDevices()).rejects.toMatchObject({
      code: 'COMMAND_TIMEOUT',
    });
  });
});
