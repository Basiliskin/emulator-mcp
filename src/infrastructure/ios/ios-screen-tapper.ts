import type { BootedDevice } from "../../domain/device/device.js";
import type { ScreenPoint } from "../../domain/input/screen-point.js";
import type { ScreenTapper } from "../../domain/input/screen-tapper.js";

export interface PhoneTap {
  tap(udid: string, x: number, y: number): Promise<void>;
}

export class IosScreenTapper implements ScreenTapper {
  constructor(private readonly phone: PhoneTap) {}

  tap(device: BootedDevice, point: ScreenPoint): Promise<void> {
    return this.phone.tap(device.address, point.x, point.y);
  }
}
