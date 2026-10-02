import type { DeviceId } from '../domain/device/device-id.js';
import { isRunning, type Device } from '../domain/device/device.js';

export type DeviceDto = {
  readonly id: string;
  readonly platform: Device['platform'];
  readonly name: string;
  readonly state: Device['state'];
  readonly type: Device['type'];
};

export function nameOrAddress(device: Device): DeviceId {
  return isRunning(device) ? (device.name ?? device.address) : device.name;
}

export function toDeviceDto(device: Device): DeviceDto {
  return {
    id: String(isRunning(device) ? device.address : device.name),
    platform: device.platform,
    name: String(nameOrAddress(device)),
    state: device.state,
    type: device.type,
  };
}
