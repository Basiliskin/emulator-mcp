import type { DeviceId } from '../device/device-id.js';
import type { AppId } from './app-id.js';

export interface AppInspector {
  isInstalled(serial: DeviceId, app: AppId): Promise<boolean>;
}
