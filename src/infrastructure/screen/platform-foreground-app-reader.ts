import { isPhysical, type BootedDevice } from "../../domain/device/device.js";
import type {
  ForegroundApp,
  ForegroundAppReader,
} from "../../domain/screen/foreground-app-reader.js";

export class PlatformForegroundAppReader implements ForegroundAppReader {
  constructor(
    private readonly physical: ForegroundAppReader,
    private readonly other: ForegroundAppReader,
  ) {}

  read(device: BootedDevice): Promise<ForegroundApp> {
    return (isPhysical(device) ? this.physical : this.other).read(device);
  }
}
