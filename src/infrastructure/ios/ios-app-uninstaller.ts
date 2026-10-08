import type { AppId } from "../../domain/app/app-id.js";
import type { AppUninstaller } from "../../domain/app/app-uninstaller.js";
import type { BootedDevice } from "../../domain/device/device.js";

export interface PhoneAppRemover {
  removeApp(udid: string, bundleId: string): Promise<void>;
}

export class IosAppUninstaller implements AppUninstaller {
  constructor(private readonly phone: PhoneAppRemover) {}

  uninstall(device: BootedDevice, app: AppId): Promise<void> {
    return this.phone.removeApp(device.address, app);
  }
}
