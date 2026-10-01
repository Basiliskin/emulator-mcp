import type { DeviceCatalog } from '../domain/device/device-catalog.js';
import { DeviceId } from '../domain/device/device-id.js';
import { toDeviceDto, type DeviceDto } from './device-dto.js';
import { findDevice } from './find-device.js';
import { ok, toFailure, type ToolResult } from './tool-result.js';

export class GetDeviceStatus {
  constructor(private readonly catalogs: readonly DeviceCatalog[]) {}

  async execute(input: { readonly device: string }): Promise<ToolResult<{ device: DeviceDto }>> {
    try {
      const found = await findDevice(this.catalogs, DeviceId.parse(input.device));
      return ok({ device: toDeviceDto(found) });
    } catch (thrown) {
      return toFailure(thrown);
    }
  }
}
