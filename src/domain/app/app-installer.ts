import type { BootedDevice } from '../device/device.js';
import type { AppPackageFile } from './app-package-file.js';

export interface AppInstaller {
  install(device: BootedDevice, file: AppPackageFile): Promise<void>;
}
