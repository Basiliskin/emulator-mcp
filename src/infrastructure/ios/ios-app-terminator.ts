import type { AppId } from "../../domain/app/app-id.js";
import type { AppTerminator } from "../../domain/app/app-terminator.js";
import type { BootedDevice } from "../../domain/device/device.js";

export interface PhoneAppStopper {
  terminateApp(udid: string, bundleId: string): Promise<void>;
}

export class IosAppTerminator implements AppTerminator {
  constructor(private readonly phone: PhoneAppStopper) {}

  terminate(device: BootedDevice, app: AppId): Promise<void> {
    return this.phone.terminateApp(device.address, app);
  }
}
