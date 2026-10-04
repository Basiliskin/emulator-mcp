import type { BootedDevice } from '../device/device.js';
import type { AppDetails } from './app-details.js';
import type { AppId } from './app-id.js';

export interface AppInspector {
  inspect(device: BootedDevice, app: AppId): Promise<AppDetails | undefined>;
}
