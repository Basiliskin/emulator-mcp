import type { AppId } from "../../domain/app/app-id.js";
import type { AppLauncher } from "../../domain/app/app-launcher.js";
import type { BootedDevice } from "../../domain/device/device.js";

export interface PhoneApps {
  launchApp(udid: string, bundleId: string): Promise<void>;
}

export class IosAppLauncher implements AppLauncher {
  constructor(private readonly phone: PhoneApps) {}

  launch(device: BootedDevice, app: AppId): Promise<void> {
    return this.phone.launchApp(device.address, app);
  }
}
