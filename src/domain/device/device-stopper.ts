import type { DeviceId } from './device-id.js';

export interface DeviceStopper {
  shutDown(device: { readonly name: DeviceId; readonly serial: DeviceId }): Promise<void>;
}
