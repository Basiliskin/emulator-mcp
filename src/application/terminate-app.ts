import { AppId } from '../domain/app/app-id.js';
import type { AppTerminator } from '../domain/app/app-terminator.js';
import type { DeviceCatalog } from '../domain/device/device-catalog.js';
import { lookUpBootedDevice } from './device-lookup.js';
import { ok, toFailure, type ToolResult } from './tool-result.js';

export class TerminateApp {
  constructor(
    private readonly catalogs: readonly DeviceCatalog[],
    private readonly terminator: AppTerminator,
  ) {}

  async execute(input: {
    readonly device: string;
    readonly appId: string;
  }): Promise<ToolResult<{ app: { id: string } }>> {
    try {
      const device = await lookUpBootedDevice(this.catalogs, input.device);
      const appId = AppId.parse(input.appId);
      await this.terminator.terminate(device, appId);
      return ok({ app: { id: appId } });
    } catch (thrown) {
      return toFailure(thrown);
    }
  }
}
