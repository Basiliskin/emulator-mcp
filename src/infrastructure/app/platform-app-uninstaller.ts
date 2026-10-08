import type { AppId } from "../../domain/app/app-id.js";
import type { AppUninstaller } from "../../domain/app/app-uninstaller.js";
import { isPhysical, type BootedDevice } from "../../domain/device/device.js";

export class PlatformAppUninstaller implements AppUninstaller {
  constructor(
    private readonly physical: AppUninstaller,
    private readonly other: AppUninstaller,
  ) {}

  uninstall(device: BootedDevice, app: AppId): Promise<void> {
    return (isPhysical(device) ? this.physical : this.other).uninstall(device, app);
  }
}
