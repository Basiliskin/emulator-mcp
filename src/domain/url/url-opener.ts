import type { BootedDevice } from '../device/device.js';
import type { Url } from './url.js';

export interface UrlOpener {
  open(device: BootedDevice, url: Url): Promise<void>;
}
