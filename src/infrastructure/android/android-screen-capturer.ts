import type { BootedDevice } from "../../domain/device/device.js";
import type { ScreenCapturer } from "../../domain/screen/screen-capturer.js";
import { DomainError } from "../../domain/shared/errors.js";
import type { Adb } from "./adb.js";

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

const isPng = (bytes: Uint8Array): boolean =>
  bytes.length > PNG_SIGNATURE.length &&
  PNG_SIGNATURE.every((byte, index) => bytes[index] === byte);

// An all-black or secure-window screenshot is still a valid PNG, so it cannot be detected here.
export class AndroidScreenCapturer implements ScreenCapturer {
  constructor(private readonly adb: Adb) {}

  async capture(device: BootedDevice): Promise<Uint8Array> {
    const bytes = await this.adb.execOut(device.address, ["screencap", "-p"]);
    if (!isPng(bytes)) {
      throw new DomainError(
        "SCREENSHOT_FAILED",
        `The device returned ${bytes.length} bytes that are not a PNG image`,
        "try again",
      );
    }
    return bytes;
  }
}
