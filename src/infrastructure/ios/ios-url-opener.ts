import type { BootedDevice } from "../../domain/device/device.js";
import type { Url } from "../../domain/url/url.js";
import type { UrlOpener } from "../../domain/url/url-opener.js";

export interface PhoneUrls {
  openUrl(udid: string, url: string): Promise<void>;
}

export class IosUrlOpener implements UrlOpener {
  constructor(private readonly phone: PhoneUrls) {}

  open(device: BootedDevice, url: Url): Promise<void> {
    return this.phone.openUrl(device.address, url);
  }
}
