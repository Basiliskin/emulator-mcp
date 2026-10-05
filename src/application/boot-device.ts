import type { DeviceBooter } from '../domain/device/device-booter.js';
import type { DeviceCatalog } from '../domain/device/device-catalog.js';
import { bootedAt, isRemote, isRunning } from '../domain/device/device.js';
import { DomainError } from '../domain/shared/errors.js';
import { nameOrAddress, toDeviceDto, type DeviceDto } from './device-dto.js';
import { lookUpDevice } from './device-lookup.js';

export class BootDevice {
  constructor(
    private readonly catalogs: readonly DeviceCatalog[],
    private readonly booter: DeviceBooter,
  ) {}

  async execute(
    input: { readonly device: string },
    options: { readonly signal?: AbortSignal | undefined } = {},
  ): Promise<{ device: DeviceDto }> {
    const found = await lookUpDevice(this.catalogs, input.device);
    if (isRemote(found)) {
      throw new DomainError(
        'DEVICE_NOT_MANAGED',
        `${nameOrAddress(found)} is a Remote Device and is not managed by this server; its lifecycle belongs to its container`,
        'Start or restart the container instead, see docker/README.md.',
      );
    }
    // A Running Device with an unknown Name is waited for under its Address; see 'Boot port and Ownership' in docs/architecture-backlog.md.
    const name = nameOrAddress(found);
    const address = isRunning(found) ? found.address : await this.booter.startEmulator(name);
    await this.booter.waitUntilBooted({ name, address }, { signal: options.signal });
    return { device: toDeviceDto(bootedAt(found, address)) };
  }
}
