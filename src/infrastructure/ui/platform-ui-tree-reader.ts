import { isPhysical, type BootedDevice } from "../../domain/device/device.js";
import type { UiTree } from "../../domain/ui/ui-tree.js";
import type { UiTreeReader } from "../../domain/ui/ui-tree-reader.js";

export class PlatformUiTreeReader implements UiTreeReader {
  constructor(
    private readonly physical: UiTreeReader,
    private readonly other: UiTreeReader,
  ) {}

  read(device: BootedDevice): Promise<UiTree> {
    return (isPhysical(device) ? this.physical : this.other).read(device);
  }
}
