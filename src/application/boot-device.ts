import type { DeviceBooter } from '../domain/device/device-booter.js';
import type { DeviceCatalog } from '../domain/device/device-catalog.js';
import { DeviceId } from '../domain/device/device-id.js';
import { toDeviceDto, type DeviceDto } from './device-dto.js';
import { findDevice } from './find-device.js';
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
      const found = await findDevice(this.catalogs, DeviceId.parse(input.device));
      const name = DeviceId.parse(found.name);
      const serial = found.state === 'shutdown' ? await this.booter.startEmulator(name) : found.id;
      await this.booter.waitUntilBooted({ name, serial }, { signal: options.signal });
      return ok({ device: toDeviceDto({ ...found, id: serial, state: 'booted' }) });
    } catch (thrown) {
      return toFailure(thrown);
    }
  }
}
