import { AppPackageFile } from '../domain/app/app-package-file.js';
import type { AppInstaller } from '../domain/app/app-installer.js';
import type { DeviceCatalog } from '../domain/device/device-catalog.js';
import { lookUpBootedDevice, refuseOnPhysicalDevice } from './device-lookup.js';

export class InstallApp {
  constructor(
    private readonly catalogs: readonly DeviceCatalog[],
    private readonly installer: AppInstaller,
  ) {}

  async execute(input: { readonly device: string; readonly path: string }): Promise<{ app: { file: string } }> {
    const device = await lookUpBootedDevice(this.catalogs, input.device);
    refuseOnPhysicalDevice(device, 'app_install', 'Install the app from the App Store on the phone by hand.');
    const file = AppPackageFile.parse(input.path);
    await this.installer.install(device, file);
    return { app: { file } };
  }
}
