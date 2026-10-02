import { AppId } from '../domain/app/app-id.js';
import type { AppDataClearer } from '../domain/app/app-data-clearer.js';
import type { DeviceCatalog } from '../domain/device/device-catalog.js';
import { lookUpBootedDevice } from './device-lookup.js';

export class ClearAppData {
  constructor(
    private readonly catalogs: readonly DeviceCatalog[],
    private readonly clearer: AppDataClearer,
  ) {}

  async execute(input: { readonly device: string; readonly appId: string }): Promise<{ app: { id: string } }> {
    const device = await lookUpBootedDevice(this.catalogs, input.device);
    const appId = AppId.parse(input.appId);
    await this.clearer.clearData(device, appId);
    return { app: { id: appId } };
  }
}
