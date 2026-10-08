import type { BootedDevice } from "../../domain/device/device.js";
import { DomainError } from "../../domain/shared/errors.js";
import type {
  ForegroundApp,
  ForegroundAppReader,
} from "../../domain/screen/foreground-app-reader.js";
import type { PhonePageSource } from "./ios-ui-tree-reader.js";
import { iosBundleIdOf, parseIosUiTree } from "./ios-ui-tree-xml-parser.js";

export class IosForegroundAppReader implements ForegroundAppReader {
  constructor(private readonly phone: PhonePageSource) {}

  async read(device: BootedDevice): Promise<ForegroundApp> {
    if (await this.phone.isLocked(device.address)) {
      throw new DomainError(
        "UI_DUMP_FAILED",
        `The iPhone ${device.address} is locked`,
        "The iPhone is locked; unlock it by hand. This server never types a passcode.",
      );
    }
    const source = await this.phone.pageSource(device.address);
    if (parseIosUiTree(source).kind === "not-a-ui-tree") {
      throw new DomainError(
        "UI_DUMP_FAILED",
        "Appium returned a page source that is not a UI tree",
        "Try screen_info again; if it keeps failing, restart the Appium session.",
      );
    }
    const bundleId = iosBundleIdOf(source);
    return bundleId === null ? null : { package: bundleId, activity: null };
  }
}
