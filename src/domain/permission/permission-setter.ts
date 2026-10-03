import type { AppId } from '../app/app-id.js';
import type { BootedDevice } from '../device/device.js';
import type { PermissionAction } from './permission-action.js';
import type { PermissionName } from './permission-name.js';

export interface PermissionSetter {
  set(device: BootedDevice, app: AppId, permission: PermissionName, action: PermissionAction): Promise<void>;
}
