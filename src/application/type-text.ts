import type { DeviceCatalog } from '../domain/device/device-catalog.js';
import { isPhysical } from '../domain/device/device.js';
import { PhoneText } from '../domain/input/phone-text.js';
import type { PhoneTextTyper } from '../domain/input/phone-text-typer.js';
import type { TextTyper } from '../domain/input/text-typer.js';
import { TypedText } from '../domain/input/typed-text.js';
import { lookUpBootedDevice } from './device-lookup.js';

export class TypeText {
  constructor(
    private readonly catalogs: readonly DeviceCatalog[],
    private readonly typer: TextTyper,
    private readonly phoneTyper: PhoneTextTyper,
  ) {}

  async execute(input: { readonly device: string; readonly text: string }): Promise<{ text: string }> {
    const device = await lookUpBootedDevice(this.catalogs, input.device);
    if (isPhysical(device)) {
      const phoneText = PhoneText.parse(input.text);
      await this.phoneTyper.type(device, phoneText);
      return { text: phoneText };
    }
    const text = TypedText.parse(input.text);
    await this.typer.type(device, text);
    return { text };
  }
}
