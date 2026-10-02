import { AppId } from '../domain/app/app-id.js';
import type { AppLauncher } from '../domain/app/app-launcher.js';
import type { DeviceCatalog } from '../domain/device/device-catalog.js';
import { lookUpBootedDevice } from './device-lookup.js';
import { ok, toFailure, type ToolResult } from './tool-result.js';

export class LaunchApp {
  constructor(
    private readonly catalogs: readonly DeviceCatalog[],
    private readonly launcher: AppLauncher,
  ) {}

  async execute(input: {
    readonly device: string;
    readonly appId: string;
  }): Promise<ToolResult<{ app: { id: string } }>> {
    try {
      const device = await lookUpBootedDevice(this.catalogs, input.device);
      const appId = AppId.parse(input.appId);
      await this.launcher.launch(device, appId);
      return ok({ app: { id: appId } });
    } catch (thrown) {
      return toFailure(thrown);
    }
  }
}
