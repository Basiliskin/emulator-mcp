import type { BootedDevice } from '../device/device.js';
import type { PhoneText } from './phone-text.js';

export interface PhoneTextTyper {
  type(device: BootedDevice, text: PhoneText): Promise<void>;
}
