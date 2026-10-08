import type { AppDetails } from "../../domain/app/app-details.js";
import type { AppId } from "../../domain/app/app-id.js";
import type { AppInspector } from "../../domain/app/app-inspector.js";
import { isPhysical, type BootedDevice } from "../../domain/device/device.js";

export class PlatformAppInspector implements AppInspector {
  constructor(
    private readonly physical: AppInspector,
    private readonly other: AppInspector,
  ) {}

  inspect(device: BootedDevice, app: AppId): Promise<AppDetails | undefined> {
    return (isPhysical(device) ? this.physical : this.other).inspect(device, app);
  }
}
