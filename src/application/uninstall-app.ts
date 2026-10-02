import { AppId } from '../domain/app/app-id.js';
import type { AppUninstaller } from '../domain/app/app-uninstaller.js';
import type { DeviceCatalog } from '../domain/device/device-catalog.js';
import { lookUpBootedDevice } from './device-lookup.js';

export class UninstallApp {
  constructor(
    private readonly catalogs: readonly DeviceCatalog[],
    private readonly uninstaller: AppUninstaller,
  ) {}

  async execute(input: { readonly device: string; readonly appId: string }): Promise<{ app: { id: string } }> {
    const device = await lookUpBootedDevice(this.catalogs, input.device);
    const appId = AppId.parse(input.appId);
    await this.uninstaller.uninstall(device, appId);
    return { app: { id: appId } };
  }
}
