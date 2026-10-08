import { isPhysical, type BootedDevice } from "../../domain/device/device.js";
import type { ScreenPoint } from "../../domain/input/screen-point.js";
import type { ScreenTapper } from "../../domain/input/screen-tapper.js";

export class PlatformScreenTapper implements ScreenTapper {
  constructor(
    private readonly physical: ScreenTapper,
    private readonly other: ScreenTapper,
  ) {}

  tap(device: BootedDevice, point: ScreenPoint): Promise<void> {
    return (isPhysical(device) ? this.physical : this.other).tap(device, point);
  }
}
