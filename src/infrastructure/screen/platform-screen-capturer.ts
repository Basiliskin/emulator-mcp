import { isPhysical, type BootedDevice } from "../../domain/device/device.js";
import type { ScreenCapturer } from "../../domain/screen/screen-capturer.js";

export class PlatformScreenCapturer implements ScreenCapturer {
  constructor(
    private readonly physical: ScreenCapturer,
    private readonly other: ScreenCapturer,
  ) {}

  capture(device: BootedDevice): Promise<Uint8Array> {
    return (isPhysical(device) ? this.physical : this.other).capture(device);
  }
}
