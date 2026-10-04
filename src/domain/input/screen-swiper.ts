import type { BootedDevice } from '../device/device.js';
import type { ScreenPoint } from './screen-point.js';
import type { SwipeDuration } from './swipe-duration.js';

export interface ScreenSwiper {
  swipe(device: BootedDevice, from: ScreenPoint, to: ScreenPoint, durationMs: SwipeDuration): Promise<void>;
}
