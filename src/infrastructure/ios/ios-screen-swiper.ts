import type { BootedDevice } from "../../domain/device/device.js";
import type { ScreenPoint } from "../../domain/input/screen-point.js";
import type { ScreenSwiper } from "../../domain/input/screen-swiper.js";
import type { SwipeDuration } from "../../domain/input/swipe-duration.js";

export interface PhoneSwipe {
  swipe(udid: string, fromX: number, fromY: number, toX: number, toY: number, durationMs: number): Promise<void>;
}

export class IosScreenSwiper implements ScreenSwiper {
  constructor(private readonly phone: PhoneSwipe) {}

  swipe(device: BootedDevice, from: ScreenPoint, to: ScreenPoint, durationMs: SwipeDuration): Promise<void> {
    return this.phone.swipe(device.address, from.x, from.y, to.x, to.y, durationMs);
  }
}
