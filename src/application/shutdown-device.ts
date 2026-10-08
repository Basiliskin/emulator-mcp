import type { DeviceCatalog } from '../domain/device/device-catalog.js';
import type { DeviceStopper } from '../domain/device/device-stopper.js';
import { isNameKnown, isRemote, isRunning, shutDown } from '../domain/device/device.js';
import { DomainError } from '../domain/shared/errors.js';
import { nameOrAddress, toDeviceDto, type DeviceDto } from './device-dto.js';
import { lookUpDevice, refuseOnPhysicalDevice } from './device-lookup.js';

export class ShutdownDevice {
  constructor(
    private readonly catalogs: readonly DeviceCatalog[],
    private readonly stopper: DeviceStopper,
  ) {}

  async execute(input: { readonly device: string }): Promise<{ device: DeviceDto }> {
    const found = await lookUpDevice(this.catalogs, input.device);
    refuseOnPhysicalDevice(found, 'device_shutdown', 'A phone is never powered off by this server; use the phone itself.');
    if (isRemote(found)) {
      throw new DomainError(
        'DEVICE_NOT_MANAGED',
        `${nameOrAddress(found)} is a Remote Device and is not managed by this server; its lifecycle belongs to its container`,
        'Stop the container instead, see docker/README.md.',
      );
    }
    if (!isRunning(found)) {
      return { device: toDeviceDto(found) };
    }
    if (!isNameKnown(found)) {
      throw new DomainError(
        'COMMAND_FAILED',
        `The name of ${found.address} could not be read yet`,
        'Retry once the device has finished booting, or call device_status first.',
      );
    }
    await this.stopper.shutDown(found);
    return { device: toDeviceDto(shutDown(found)) };
  }
}
