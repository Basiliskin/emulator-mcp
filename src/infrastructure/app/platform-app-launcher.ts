import type { AppId } from "../../domain/app/app-id.js";
import type { AppLauncher } from "../../domain/app/app-launcher.js";
import { isPhysical, type BootedDevice } from "../../domain/device/device.js";

export class PlatformAppLauncher implements AppLauncher {
  constructor(
    private readonly physical: AppLauncher,
    private readonly other: AppLauncher,
  ) {}

  launch(device: BootedDevice, app: AppId): Promise<void> {
    return (isPhysical(device) ? this.physical : this.other).launch(device, app);
  }
}
