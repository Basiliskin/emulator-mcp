import type { DeviceCatalog } from '../domain/device/device-catalog.js';
import type { TextTyper } from '../domain/input/text-typer.js';
import { TypedText } from '../domain/input/typed-text.js';
import { lookUpBootedDevice } from './device-lookup.js';

export class TypeText {
  constructor(
    private readonly catalogs: readonly DeviceCatalog[],
    private readonly typer: TextTyper,
  ) {}

  async execute(input: { readonly device: string; readonly text: string }): Promise<{ text: string }> {
    const device = await lookUpBootedDevice(this.catalogs, input.device);
    const text = TypedText.parse(input.text);
    await this.typer.type(device, text);
    return { text };
  }
}
