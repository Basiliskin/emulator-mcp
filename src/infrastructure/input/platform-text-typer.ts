import { isPhysical, type BootedDevice } from "../../domain/device/device.js";
import { PhoneText } from "../../domain/input/phone-text.js";
import type { PhoneTextTyper } from "../../domain/input/phone-text-typer.js";
import type { TextTyper } from "../../domain/input/text-typer.js";
import type { TypedText } from "../../domain/input/typed-text.js";

export class PlatformTextTyper implements TextTyper {
  constructor(
    private readonly physical: PhoneTextTyper,
    private readonly other: TextTyper,
  ) {}

  type(device: BootedDevice, text: TypedText): Promise<void> {
    return isPhysical(device) ? this.physical.type(device, PhoneText.parse(text)) : this.other.type(device, text);
  }
}
