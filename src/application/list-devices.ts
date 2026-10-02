import type { DeviceCatalog } from '../domain/device/device-catalog.js';
import { toDeviceDto, type DeviceDto } from './device-dto.js';

export class ListDevices {
  constructor(private readonly catalogs: readonly DeviceCatalog[]) {}

  async execute(): Promise<{ devices: DeviceDto[] }> {
    const devices: DeviceDto[] = [];
    for (const catalog of this.catalogs) {
      for (const device of await catalog.listDevices()) devices.push(toDeviceDto(device));
    }
    return { devices };
  }
}
