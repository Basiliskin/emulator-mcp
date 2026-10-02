import type { BootedDevice } from '../device/device.js';
import type { AppId } from './app-id.js';

export interface AppUninstaller {
  uninstall(device: BootedDevice, app: AppId): Promise<void>;
}
