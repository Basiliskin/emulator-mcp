import { AppId } from '../domain/app/app-id.js';
import type { AppInspector } from '../domain/app/app-inspector.js';
import type { DeviceCatalog } from '../domain/device/device-catalog.js';
import { lookUpBootedDevice } from './device-lookup.js';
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
      const device = await lookUpBootedDevice(this.catalogs, input.device);
      const appId = AppId.parse(input.appId);
      const installed = await this.inspector.isInstalled(device, appId);
      return ok({ app: { id: appId, installed } });
    } catch (thrown) {
      return toFailure(thrown);
    }
  }
}
