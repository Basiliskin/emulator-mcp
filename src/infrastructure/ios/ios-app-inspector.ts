import type { AppDetails } from "../../domain/app/app-details.js";
import type { AppId } from "../../domain/app/app-id.js";
import type { AppInspector } from "../../domain/app/app-inspector.js";
import type { BootedDevice } from "../../domain/device/device.js";

export interface PhoneAppDetails {
  appDetails(udid: string, bundleId: string): Promise<{ versionName?: string } | undefined>;
}

export class IosAppInspector implements AppInspector {
  constructor(private readonly phone: PhoneAppDetails) {}

  async inspect(device: BootedDevice, app: AppId): Promise<AppDetails | undefined> {
    const found = await this.phone.appDetails(device.address, app);
    if (found === undefined) return undefined;
    return found.versionName === undefined ? {} : { versionName: found.versionName };
  }
}
