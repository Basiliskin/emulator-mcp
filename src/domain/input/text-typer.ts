import type { BootedDevice } from '../device/device.js';
import type { TypedText } from './typed-text.js';

export interface TextTyper {
  type(device: BootedDevice, text: TypedText): Promise<void>;
}
