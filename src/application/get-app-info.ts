import { AppId } from '../domain/app/app-id.js';
import type { AppInspector } from '../domain/app/app-inspector.js';
import type { DeviceCatalog } from '../domain/device/device-catalog.js';
import { lookUpBootedDevice } from './device-lookup.js';

export type AppInfo =
  | { id: string; installed: false }
  | { id: string; installed: true; versionCode?: number; versionName?: string };

export class GetAppInfo {
  constructor(
    private readonly catalogs: readonly DeviceCatalog[],
    private readonly inspector: AppInspector,
  ) {}

  async execute(input: { readonly device: string; readonly appId: string }): Promise<{ app: AppInfo }> {
    const device = await lookUpBootedDevice(this.catalogs, input.device);
    const appId = AppId.parse(input.appId);
    const details = await this.inspector.inspect(device, appId);
    if (!details) return { app: { id: appId, installed: false } };
    return { app: { id: appId, installed: true, ...details } };
  }
}
