import type { DeviceId } from '../../domain/device/device-id.js';

export class ConnectedNetworkDevices {
  private readonly serials = new Set<string>();

  add(serial: DeviceId): void {
    this.serials.add(serial);
  }

  has(serial: string): boolean {
    return this.serials.has(serial);
  }
}
