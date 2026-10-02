import { AppId } from '../domain/app/app-id.js';
import type { AppInspector } from '../domain/app/app-inspector.js';
import type { DeviceCatalog } from '../domain/device/device-catalog.js';
import { DeviceId } from '../domain/device/device-id.js';
import { DomainError } from '../domain/shared/errors.js';
import { findDevice } from './find-device.js';
import { ok, toFailure, type ToolResult } from './tool-result.js';

export class GetAppInfo {
  constructor(
    private readonly catalogs: readonly DeviceCatalog[],
    private readonly inspector: AppInspector,
  ) {}

  async execute(input: {
    readonly device: string;
    readonly appId: string;
  }): Promise<ToolResult<{ app: { id: string; installed: boolean } }>> {
    try {
      const found = await findDevice(this.catalogs, DeviceId.parse(input.device));
      if (found.state === 'shutdown' || found.state === 'offline') {
        throw new DomainError('DEVICE_NOT_BOOTED', `Device ${found.name} is not running`, 'call device_boot first');
      }
      const appId = AppId.parse(input.appId);
      const installed = await this.inspector.isInstalled(found.id, appId);
      return ok({ app: { id: appId, installed } });
    } catch (thrown) {
      return toFailure(thrown);
    }
  }
}
