import type { BootedDevice } from "../../domain/device/device.js";
import type { ScreenCapturer } from "../../domain/screen/screen-capturer.js";
import { requirePng } from "../screen/png.js";
import type { Adb } from "./adb.js";

// An all-black or secure-window screenshot is still a valid PNG, so it cannot be detected here.
export class AndroidScreenCapturer implements ScreenCapturer {
  constructor(private readonly adb: Adb) {}

  async capture(device: BootedDevice): Promise<Uint8Array> {
    return requirePng(await this.adb.execOut(device.address, ["screencap", "-p"]));
  }
}
