import type { NamedRunningDevice } from './device.js';

export interface DeviceStopper {
  shutDown(device: NamedRunningDevice): Promise<void>;
}
