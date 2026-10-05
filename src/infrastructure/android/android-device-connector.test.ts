import { describe, expect, it } from 'vitest';
import { Host } from '../../domain/device/remote-host.js';
import { Port } from '../../domain/device/remote-port.js';
import { FakeCommandRunner } from '../command/fake-command-runner.js';
import { Adb } from './adb.js';
import { AndroidDeviceConnector } from './android-device-connector.js';
import { ConnectedNetworkDevices } from './connected-network-devices.js';

const ADB = 'adb';
// Unproven, hand-written, no real capture of adb connect output.
const LISTED = 'List of devices attached\n10.0.0.5:5555\tdevice\n';

function setup() {
  const runner = new FakeCommandRunner();
  runner.respondWith(ADB, ['connect', '10.0.0.5:5555'], { stdout: 'connected to 10.0.0.5:5555\n' });
  runner.respondWith(ADB, ['devices', '-l'], { stdout: `${LISTED}emulator-5554\tdevice\n` });
  const connected = new ConnectedNetworkDevices();
  const adb = new Adb(runner, { adbPath: ADB, commandTimeoutMs: 1_000 }, connected);
  return { adb, connected, connector: new AndroidDeviceConnector(adb, connected) };
}

describe('AndroidDeviceConnector', () => {
  it('returns a remote running device addressed host:port and registers it', async () => {
    const { connector, connected } = setup();
    const device = await connector.connect(Host.parse('10.0.0.5'), Port.parse(5555));
    expect(device).toEqual({
      platform: 'android',
      type: 'emulator',
      name: undefined,
      address: '10.0.0.5:5555',
      state: 'booted',
      remote: true,
    });
    expect(connected.has('10.0.0.5:5555')).toBe(true);
  });

  it('is idempotent: connecting twice lists the serial once', async () => {
    const { adb, connector } = setup();
    await connector.connect(Host.parse('10.0.0.5'), Port.parse(5555));
    await connector.connect(Host.parse('10.0.0.5'), Port.parse(5555));
    const serials = (await adb.listEmulators()).map((row) => row.serial);
    expect(serials).toEqual(['10.0.0.5:5555', 'emulator-5554']);
  });
});
