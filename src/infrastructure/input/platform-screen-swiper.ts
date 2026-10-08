import { isPhysical, type BootedDevice } from "../../domain/device/device.js";
import type { ScreenPoint } from "../../domain/input/screen-point.js";
import type { ScreenSwiper } from "../../domain/input/screen-swiper.js";
import type { SwipeDuration } from "../../domain/input/swipe-duration.js";

export class PlatformScreenSwiper implements ScreenSwiper {
  constructor(
    private readonly physical: ScreenSwiper,
    private readonly other: ScreenSwiper,
  ) {}

  swipe(device: BootedDevice, from: ScreenPoint, to: ScreenPoint, durationMs: SwipeDuration): Promise<void> {
    return (isPhysical(device) ? this.physical : this.other).swipe(device, from, to, durationMs);
  }
}
