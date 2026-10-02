import type { DeviceBooter } from '../domain/device/device-booter.js';
import type { DeviceCatalog } from '../domain/device/device-catalog.js';
import { bootedAt, isRunning } from '../domain/device/device.js';
import { nameOrAddress, toDeviceDto, type DeviceDto } from './device-dto.js';
import { lookUpDevice } from './device-lookup.js';
import { ok, toFailure, type ToolResult } from './tool-result.js';

export class BootDevice {
  constructor(
    private readonly catalogs: readonly DeviceCatalog[],
    private readonly booter: DeviceBooter,
  ) {}

  async execute(
    input: { readonly device: string },
    options: { readonly signal?: AbortSignal | undefined } = {},
  ): Promise<ToolResult<{ device: DeviceDto }>> {
    try {
      const found = await lookUpDevice(this.catalogs, input.device);
      // A Running Device with an unknown Name is waited for under its Address; see 'Boot port and Ownership' in docs/architecture-backlog.md.
      const name = nameOrAddress(found);
      const address = isRunning(found) ? found.address : await this.booter.startEmulator(name);
      await this.booter.waitUntilBooted({ name, address }, { signal: options.signal });
      return ok({ device: toDeviceDto(bootedAt(found, address)) });
    } catch (thrown) {
      return toFailure(thrown);
    }
  }
}
