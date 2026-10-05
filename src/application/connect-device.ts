import type { DeviceConnector } from '../domain/device/device-connector.js';
import { Host } from '../domain/device/remote-host.js';
import { Port } from '../domain/device/remote-port.js';
import { toDeviceDto, type DeviceDto } from './device-dto.js';

export class ConnectDevice {
  constructor(private readonly connector: DeviceConnector) {}

  async execute(input: { readonly host: string; readonly port: number | string }): Promise<{ device: DeviceDto }> {
    const host = Host.parse(input.host);
    const port = Port.parse(input.port);
    return { device: toDeviceDto(await this.connector.connect(host, port)) };
  }
}
