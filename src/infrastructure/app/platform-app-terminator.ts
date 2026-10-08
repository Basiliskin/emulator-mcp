import type { AppId } from "../../domain/app/app-id.js";
import type { AppTerminator } from "../../domain/app/app-terminator.js";
import { isPhysical, type BootedDevice } from "../../domain/device/device.js";

export class PlatformAppTerminator implements AppTerminator {
  constructor(
    private readonly physical: AppTerminator,
    private readonly other: AppTerminator,
  ) {}

  terminate(device: BootedDevice, app: AppId): Promise<void> {
    return (isPhysical(device) ? this.physical : this.other).terminate(device, app);
  }
}
