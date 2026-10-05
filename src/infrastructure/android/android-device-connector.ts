import type { RunningDevice } from '../../domain/device/device.js';
import type { DeviceConnector } from '../../domain/device/device-connector.js';
import type { Host } from '../../domain/device/remote-host.js';
import type { Port } from '../../domain/device/remote-port.js';
import type { Adb } from './adb.js';
import type { ConnectedNetworkDevices } from './connected-network-devices.js';

export class AndroidDeviceConnector implements DeviceConnector {
  constructor(
    private readonly adb: Adb,
    private readonly connected: ConnectedNetworkDevices,
  ) {}

  async connect(host: Host, port: Port): Promise<RunningDevice> {
    const listed = await this.adb.connect(host, port);
    this.connected.add(listed.serial);
    return {
      platform: 'android',
      type: 'emulator',
      name: undefined,
      address: listed.serial,
      state: 'booted',
      remote: true,
    };
  }
}
