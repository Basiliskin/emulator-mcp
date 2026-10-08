import type { BootedDevice } from '../device/device.js';
import type { AppId } from './app-id.js';
import type { StoreAppReference } from './store-app-reference.js';

export interface StoreAppInstaller {
  install(device: BootedDevice, reference: StoreAppReference): Promise<AppId>;
}
