import type { BootedDevice } from "../../domain/device/device.js";
import type { ScreenCapturer } from "../../domain/screen/screen-capturer.js";
import { DomainError } from "../../domain/shared/errors.js";
import { requirePng } from "../screen/png.js";

export interface PhoneScreen {
  isLocked(udid: string): Promise<boolean>;
  screenshot(udid: string): Promise<Uint8Array>;
}

export class IosScreenCapturer implements ScreenCapturer {
  constructor(private readonly phone: PhoneScreen) {}

  async capture(device: BootedDevice): Promise<Uint8Array> {
    if (await this.phone.isLocked(device.address)) {
      throw new DomainError(
        "SCREENSHOT_FAILED",
        `The iPhone ${device.address} is locked`,
        "The iPhone is locked; unlock it by hand. This server never types a passcode.",
      );
    }
    return requirePng(await this.phone.screenshot(device.address));
  }
}
