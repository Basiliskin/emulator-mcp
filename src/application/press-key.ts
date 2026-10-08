import type { DeviceCatalog } from '../domain/device/device-catalog.js';
import { isPhysical } from '../domain/device/device.js';
import type { KeyPresser } from '../domain/input/key-presser.js';
import { Key, PHYSICAL_DEVICE_KEY_NAMES, isOnPhysicalDevice } from '../domain/input/key.js';
import { lookUpBootedDevice, refuseOnPhysicalDevice } from './device-lookup.js';

export class PressKey {
  constructor(
    private readonly catalogs: readonly DeviceCatalog[],
    private readonly presser: KeyPresser,
  ) {}

  async execute(input: { readonly device: string; readonly key: string }): Promise<{ key: string }> {
    const device = await lookUpBootedDevice(this.catalogs, input.device);
    const key = Key.parse(input.key);
    if (isPhysical(device)) {
      const hint = isOnPhysicalDevice(key)
        ? 'Pressing a Key on a Physical Device is not available yet.'
        : `An iPhone has only these Keys: ${PHYSICAL_DEVICE_KEY_NAMES.join(', ')}; ${key} has no equivalent and is never imitated.`;
      refuseOnPhysicalDevice(device, 'ui_press_key', hint);
    }
    await this.presser.press(device, key);
    return { key };
  }
}
