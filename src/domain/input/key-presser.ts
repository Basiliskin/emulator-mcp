import type { BootedDevice } from '../device/device.js';
import type { Key } from './key.js';

export interface KeyPresser {
  press(device: BootedDevice, key: Key): Promise<void>;
}
