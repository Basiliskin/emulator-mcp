import { isPhysical, type BootedDevice } from "../../domain/device/device.js";
import type { Url } from "../../domain/url/url.js";
import type { UrlOpener } from "../../domain/url/url-opener.js";

export class PlatformUrlOpener implements UrlOpener {
  constructor(
    private readonly physical: UrlOpener,
    private readonly other: UrlOpener,
  ) {}

  open(device: BootedDevice, url: Url): Promise<void> {
    return (isPhysical(device) ? this.physical : this.other).open(device, url);
  }
}
