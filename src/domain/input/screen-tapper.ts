import type { BootedDevice } from '../device/device.js';
import type { ScreenPoint } from './screen-point.js';

export interface ScreenTapper {
  tap(device: BootedDevice, point: ScreenPoint): Promise<void>;
}
