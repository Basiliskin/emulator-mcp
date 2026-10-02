import type { BootedDevice } from '../device/device.js';
import type { AppId } from './app-id.js';

export interface AppInspector {
  isInstalled(device: BootedDevice, app: AppId): Promise<boolean>;
}
