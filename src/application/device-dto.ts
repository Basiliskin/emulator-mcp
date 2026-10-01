import type { Device } from '../domain/device/device.js';

export type DeviceDto = {
  readonly id: string;
  readonly platform: Device['platform'];
  readonly name: string;
  readonly state: Device['state'];
  readonly type: Device['type'];
};

export function toDeviceDto(device: Device): DeviceDto {
  return {
    id: String(device.id),
    platform: device.platform,
    name: device.name,
    state: device.state,
    type: device.type,
  };
}
