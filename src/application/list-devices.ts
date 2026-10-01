import type { DeviceCatalog } from '../domain/device/device-catalog.js';
import type { Device } from '../domain/device/device.js';
import { ok, toFailure, type ToolResult } from './tool-result.js';

export type DeviceDto = {
  readonly id: string;
  readonly platform: Device['platform'];
  readonly name: string;
  readonly state: Device['state'];
  readonly type: Device['type'];
};

export class ListDevices {
  constructor(private readonly catalogs: readonly DeviceCatalog[]) {}

  async execute(): Promise<ToolResult<{ devices: DeviceDto[] }>> {
    try {
      const devices: DeviceDto[] = [];
      for (const catalog of this.catalogs) {
        for (const device of await catalog.listDevices()) devices.push(toDeviceDto(device));
      }
      return ok({ devices });
    } catch (thrown) {
      return toFailure(thrown);
    }
  }
}

function toDeviceDto(device: Device): DeviceDto {
  return {
    id: String(device.id),
    platform: device.platform,
    name: device.name,
    state: device.state,
    type: device.type,
  };
}
