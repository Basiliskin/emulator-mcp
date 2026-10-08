import type { BootedDevice } from "../../domain/device/device.js";
import type { PhoneText } from "../../domain/input/phone-text.js";
import type { PhoneTextTyper } from "../../domain/input/phone-text-typer.js";

export interface PhoneKeyboard {
  typeText(udid: string, text: string): Promise<void>;
}

export class IosTextTyper implements PhoneTextTyper {
  constructor(private readonly phone: PhoneKeyboard) {}

  type(device: BootedDevice, text: PhoneText): Promise<void> {
    return this.phone.typeText(device.address, text);
  }
}
