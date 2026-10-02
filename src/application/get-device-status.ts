import type { DeviceCatalog } from '../domain/device/device-catalog.js';
import { toDeviceDto, type DeviceDto } from './device-dto.js';
import { lookUpDevice } from './device-lookup.js';

export class GetDeviceStatus {
  constructor(private readonly catalogs: readonly DeviceCatalog[]) {}

  async execute(input: { readonly device: string }): Promise<{ device: DeviceDto }> {
    const found = await lookUpDevice(this.catalogs, input.device);
    return { device: toDeviceDto(found) };
  }
}
