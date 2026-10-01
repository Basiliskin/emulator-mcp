import type { DeviceCatalog } from '../domain/device/device-catalog.js';
import { DeviceId } from '../domain/device/device-id.js';
import type { DeviceStopper } from '../domain/device/device-stopper.js';
import { DomainError } from '../domain/shared/errors.js';
import { toDeviceDto, type DeviceDto } from './device-dto.js';
import { findDevice } from './find-device.js';
import { ok, toFailure, type ToolResult } from './tool-result.js';

export class ShutdownDevice {
  constructor(
    private readonly catalogs: readonly DeviceCatalog[],
    private readonly stopper: DeviceStopper,
  ) {}

  async execute(input: { readonly device: string }): Promise<ToolResult<{ device: DeviceDto }>> {
    try {
      const found = await findDevice(this.catalogs, DeviceId.parse(input.device));
      if (found.state === 'shutdown') {
        return ok({ device: toDeviceDto(found) });
      }
      // The catalog falls back to the adb serial when it cannot read the AVD name (mid-boot).
      if (found.name === String(found.id)) {
        throw new DomainError(
          'COMMAND_FAILED',
          `The name of ${found.name} could not be read yet`,
          'Retry once the device has finished booting, or call device_status first.',
        );
      }
      await this.stopper.shutDown({ name: DeviceId.parse(found.name), serial: found.id });
      return ok({ device: toDeviceDto({ ...found, id: DeviceId.parse(found.name), state: 'shutdown' }) });
    } catch (thrown) {
      return toFailure(thrown);
    }
  }
}
