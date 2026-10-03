import type { DeviceCatalog } from '../domain/device/device-catalog.js';
import type { KeyPresser } from '../domain/input/key-presser.js';
import { Key } from '../domain/input/key.js';
import { lookUpBootedDevice } from './device-lookup.js';

export class PressKey {
  constructor(
    private readonly catalogs: readonly DeviceCatalog[],
    private readonly presser: KeyPresser,
  ) {}

  async execute(input: { readonly device: string; readonly key: string }): Promise<{ key: string }> {
    const device = await lookUpBootedDevice(this.catalogs, input.device);
    const key = Key.parse(input.key);
    await this.presser.press(device, key);
    return { key };
  }
}
