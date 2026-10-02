import type { DeviceCatalog } from '../domain/device/device-catalog.js';
import type { DeviceStopper } from '../domain/device/device-stopper.js';
import { isNameKnown, isRunning, shutDown } from '../domain/device/device.js';
import { DomainError } from '../domain/shared/errors.js';
import { toDeviceDto, type DeviceDto } from './device-dto.js';
import { lookUpDevice } from './device-lookup.js';
import { ok, toFailure, type ToolResult } from './tool-result.js';

export class ShutdownDevice {
  constructor(
    private readonly catalogs: readonly DeviceCatalog[],
    private readonly stopper: DeviceStopper,
  ) {}

  async execute(input: { readonly device: string }): Promise<ToolResult<{ device: DeviceDto }>> {
    try {
      const found = await lookUpDevice(this.catalogs, input.device);
      if (!isRunning(found)) {
        return ok({ device: toDeviceDto(found) });
      }
      if (!isNameKnown(found)) {
        throw new DomainError(
          'COMMAND_FAILED',
          `The name of ${found.address} could not be read yet`,
          'Retry once the device has finished booting, or call device_status first.',
        );
      }
      await this.stopper.shutDown(found);
      return ok({ device: toDeviceDto(shutDown(found)) });
    } catch (thrown) {
      return toFailure(thrown);
    }
  }
}
