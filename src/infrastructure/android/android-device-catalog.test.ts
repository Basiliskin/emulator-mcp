import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { FakeCommandRunner } from '../command/fake-command-runner.js';
import { DeviceId } from '../../domain/device/device-id.js';
import { Adb } from './adb.js';
import { AndroidDeviceCatalog } from './android-device-catalog.js';
import { parseAvdList, parseAvdName } from './avd-name-parser.js';
import { ConnectedNetworkDevices } from './connected-network-devices.js';

const fixture = (name: string): string =>
  readFileSync(new URL(`./__fixtures__/${name}`, import.meta.url), 'utf8');

const config = { emulatorPath: 'emulator', commandTimeoutMs: 1234 };
const catalogOver = (runner: FakeCommandRunner): AndroidDeviceCatalog =>
  new AndroidDeviceCatalog(runner, new Adb(runner, { adbPath: 'adb', commandTimeoutMs: 1234 }), config);
const AVD = 'Medium_Phone_API_36.1';
const SERIAL = 'emulator-5554';

const scenario = (devicesFixture: string, avdList = fixture('emulator-list-avds.txt')) => {
  const runner = new FakeCommandRunner()
    .respondWith('adb', ['devices', '-l'], { stdout: fixture(devicesFixture) })
    .respondWith('emulator', ['-list-avds'], { stdout: avdList })
    .respondWith('adb', ['-s', SERIAL, 'emu', 'avd', 'name'], { stdout: fixture('adb-emu-avd-name.txt') });
  return { runner, catalog: catalogOver(runner) };
};

describe('parsers', () => {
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
      { platform: 'android', type: 'emulator', name: AVD, state: 'shutdown' },
    ]);
    expect(runner.calls).toEqual([
      { command: 'adb', args: ['devices', '-l'], timeoutMs: 1234 },
      { command: 'emulator', args: ['-list-avds'], timeoutMs: 1234 },
    ]);
  });

  it('lists a booted emulator once, not again as shutdown', async () => {
    const { catalog, runner } = scenario('adb-devices-l.booted.txt');
    expect(await catalog.listDevices()).toEqual([
      { platform: 'android', type: 'emulator', name: AVD, address: SERIAL, state: 'booted' },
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
      { platform: 'android', type: 'emulator', name: AVD, address: SERIAL, state: 'offline' },
    ]);
  });

  it('keeps the same name across boot while the address appears', async () => {
    const [before] = await scenario('adb-devices-l.no-device.txt').catalog.listDevices();
    const [after] = await scenario('adb-devices-l.booted.txt').catalog.listDevices();
    expect(before !== undefined && 'address' in before).toBe(false);
    expect(after !== undefined && 'address' in after && after.address).toBe(SERIAL);
    expect(before?.name).toBe(after?.name);
  });

  it('lists a second AVD as shutdown while only one runs', async () => {
    const runner = new FakeCommandRunner()
      .respondWith('adb', ['devices', '-l'], {
        stdout: fixture('adb-devices-l.booted.txt'),
      })
      .respondWith('emulator', ['-list-avds'], { stdout: `${AVD}\r\nPixel_8\r\n` })
      .respondWith('adb', ['-s', SERIAL, 'emu', 'avd', 'name'], { stdout: fixture('adb-emu-avd-name.txt') });
    const devices = await catalogOver(runner).listDevices();
    expect(devices.map((d) => [d.name, d.state])).toEqual([
      [AVD, 'booted'],
      ['Pixel_8', 'shutdown'],
    ]);
  });

  it('leaves the name absent and keeps the address when the AVD name cannot be read', async () => {
    const runner = new FakeCommandRunner()
      .respondWith('adb', ['devices', '-l'], { stdout: fixture('adb-devices-l.booted.txt') })
      .respondWith('emulator', ['-list-avds'], { stdout: '' })
      .respondWith('adb', ['-s', SERIAL, 'emu', 'avd', 'name'], { exitCode: 1, stdout: '' });
    const devices = await catalogOver(runner).listDevices();
    expect(devices).toEqual([{ platform: 'android', type: 'emulator', name: undefined, address: SERIAL, state: 'booted' }]);
  });

  it('lists a nameless running emulator and every AVD once, each AVD as shutdown', async () => {
    const runner = new FakeCommandRunner()
      .respondWith('adb', ['devices', '-l'], { stdout: fixture('adb-devices-l.booted.txt') })
      .respondWith('emulator', ['-list-avds'], { stdout: `${AVD}\r\nPixel_8\r\n` })
      .respondWith('adb', ['-s', SERIAL, 'emu', 'avd', 'name'], { exitCode: 1, stdout: '' });
    const devices = await catalogOver(runner).listDevices();
    expect(devices.map((d) => [d.name, d.state])).toEqual([
      [undefined, 'booted'],
      [AVD, 'shutdown'],
      ['Pixel_8', 'shutdown'],
    ]);
  });

  it('leaves the name absent when the name lookup times out', async () => {
    const runner = new FakeCommandRunner()
      .respondWith('adb', ['devices', '-l'], { stdout: fixture('adb-devices-l.booted.txt') })
      .respondWith('emulator', ['-list-avds'], { stdout: '' })
      .failTimeout('adb', ['-s', SERIAL, 'emu', 'avd', 'name']);
    const devices = await catalogOver(runner).listDevices();
    expect(devices).toEqual([{ platform: 'android', type: 'emulator', name: undefined, address: SERIAL, state: 'booted' }]);
  });

  it('still returns running devices when the emulator binary is missing', async () => {
    const runner = new FakeCommandRunner()
      .respondWith('adb', ['devices', '-l'], { stdout: fixture('adb-devices-l.booted.txt') })
      .respondWith('adb', ['-s', SERIAL, 'emu', 'avd', 'name'], { stdout: fixture('adb-emu-avd-name.txt') })
      .failNotFound('emulator', ['-list-avds']);
    const devices = await catalogOver(runner).listDevices();
    expect(devices.map((d) => 'address' in d && d.address)).toEqual([SERIAL]);
  });

  it('propagates COMMAND_TIMEOUT from adb devices', async () => {
    const runner = new FakeCommandRunner().failTimeout('adb', ['devices', '-l']);
    await expect(catalogOver(runner).listDevices()).rejects.toMatchObject({
      code: 'COMMAND_TIMEOUT',
    });
  });
});

describe('AndroidDeviceCatalog with connected network devices', () => {
  const REMOTE = '10.0.0.5:5555';
  const NAME_PROPERTY_ARGS = ['-s', REMOTE, 'shell', 'getprop', 'ro.boot.qemu.avd_name'];
  // Hand-written, unproven: no capture of a real container's AVD-name property exists.
  const listing = (remoteState: string): string =>
    `List of devices attached\nemulator-5554\tdevice\n${REMOTE}\t${remoteState}\n10.0.0.6:5555\tdevice\n`;

  const remoteScenario = (devicesStdout: string, respond: (runner: FakeCommandRunner) => FakeCommandRunner) => {
    const runner = respond(
      new FakeCommandRunner()
        .respondWith('adb', ['devices', '-l'], { stdout: devicesStdout })
        .respondWith('emulator', ['-list-avds'], { stdout: '' })
        .respondWith('adb', ['-s', SERIAL, 'emu', 'avd', 'name'], { stdout: fixture('adb-emu-avd-name.txt') }),
    );
    const connected = new ConnectedNetworkDevices();
    connected.add(DeviceId.parse(REMOTE));
    const adb = new Adb(runner, { adbPath: 'adb', commandTimeoutMs: 1234 }, connected);
    return { runner, catalog: new AndroidDeviceCatalog(runner, adb, config, connected) };
  };

  it('lists a registered serial as a remote booted Device named by the property, leaving the local row unchanged', async () => {
    const { catalog, runner } = remoteScenario(listing('device'), (r) =>
      r.respondWith('adb', NAME_PROPERTY_ARGS, { stdout: 'Pixel_Dataset\r\n' }),
    );
    expect(await catalog.listDevices()).toEqual([
      { platform: 'android', type: 'emulator', name: AVD, address: SERIAL, state: 'booted' },
      { platform: 'android', type: 'emulator', name: 'Pixel_Dataset', address: REMOTE, state: 'booted', remote: true },
    ]);
    const consoleCalls = runner.calls.filter((call) => call.args.includes('emu'));
    expect(consoleCalls.map((call) => call.args[1])).toEqual([SERIAL]);
  });

  it('identifies the Device by its Address when the property is empty or whitespace', async () => {
    const { catalog } = remoteScenario(listing('device'), (r) =>
      r.respondWith('adb', NAME_PROPERTY_ARGS, { stdout: '  \r\n' }),
    );
    const remote = (await catalog.listDevices()).find((d) => 'address' in d && d.address === REMOTE);
    expect(remote).toEqual({ platform: 'android', type: 'emulator', name: undefined, address: REMOTE, state: 'booted', remote: true });
  });

  it('keeps the Device listed with no Name when the property read exits nonzero', async () => {
    const { catalog } = remoteScenario(listing('device'), (r) =>
      r.respondWith('adb', NAME_PROPERTY_ARGS, { exitCode: 1, stdout: '', stderr: 'error\n' }),
    );
    const remote = (await catalog.listDevices()).find((d) => 'address' in d && d.address === REMOTE);
    expect(remote).toMatchObject({ name: undefined, address: REMOTE, remote: true });
  });

  it('keeps every Device listed when the property read times out', async () => {
    const { catalog } = remoteScenario(listing('device'), (r) => r.failTimeout('adb', NAME_PROPERTY_ARGS));
    const devices = await catalog.listDevices();
    expect(devices.map((d) => ('address' in d ? d.address : d.name))).toEqual([SERIAL, REMOTE]);
    expect(devices[1]).toMatchObject({ name: undefined, remote: true });
  });

  it('does not list an unregistered network serial', async () => {
    const { catalog } = remoteScenario(listing('device'), (r) =>
      r.respondWith('adb', NAME_PROPERTY_ARGS, { stdout: 'Pixel_Dataset\n' }),
    );
    const addresses = (await catalog.listDevices()).map((d) => ('address' in d ? d.address : undefined));
    expect(addresses).not.toContain('10.0.0.6:5555');
  });

  it('does not report a registered serial that adb shows offline as booted', async () => {
    const { catalog } = remoteScenario(listing('offline'), (r) =>
      r.respondWith('adb', NAME_PROPERTY_ARGS, { stdout: '' }),
    );
    const remote = (await catalog.listDevices()).find((d) => 'address' in d && d.address === REMOTE);
    expect(remote).toMatchObject({ state: 'offline', remote: true });
  });

  it('does not list a registered serial that left the adb output', async () => {
    const { catalog } = remoteScenario('List of devices attached\nemulator-5554\tdevice\n', (r) => r);
    const addresses = (await catalog.listDevices()).map((d) => ('address' in d ? d.address : undefined));
    expect(addresses).toEqual([SERIAL]);
  });
});
