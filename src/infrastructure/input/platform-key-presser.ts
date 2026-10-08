import { isPhysical, type BootedDevice } from "../../domain/device/device.js";
import type { Key } from "../../domain/input/key.js";
import type { KeyPresser } from "../../domain/input/key-presser.js";

export class PlatformKeyPresser implements KeyPresser {
  constructor(
    private readonly physical: KeyPresser,
    private readonly other: KeyPresser,
  ) {}

  press(device: BootedDevice, key: Key): Promise<void> {
    return (isPhysical(device) ? this.physical : this.other).press(device, key);
  }
}
