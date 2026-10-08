import type { BootedDevice } from "../../domain/device/device.js";
import { DomainError } from "../../domain/shared/errors.js";
import type { UiTree } from "../../domain/ui/ui-tree.js";
import type { UiTreeReader } from "../../domain/ui/ui-tree-reader.js";
import { parseIosUiTree } from "./ios-ui-tree-xml-parser.js";

export interface PhonePageSource {
  isLocked(udid: string): Promise<boolean>;
  pageSource(udid: string): Promise<string>;
}

export class IosUiTreeReader implements UiTreeReader {
  constructor(private readonly phone: PhonePageSource) {}

  async read(device: BootedDevice): Promise<UiTree> {
    if (await this.phone.isLocked(device.address)) {
      throw new DomainError(
        "UI_DUMP_FAILED",
        `The iPhone ${device.address} is locked`,
        "The iPhone is locked; unlock it by hand. This server never types a passcode.",
      );
    }
    const outcome = parseIosUiTree(await this.phone.pageSource(device.address));
    if (outcome.kind === "not-a-ui-tree") {
      throw new DomainError(
        "UI_DUMP_FAILED",
        "Appium returned a page source that is not a UI tree",
        "Try ui_dump again; if it keeps failing, restart the Appium session.",
      );
    }
    return outcome.tree;
  }
}
