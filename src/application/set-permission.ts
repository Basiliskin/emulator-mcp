import { AppId } from '../domain/app/app-id.js';
import type { DeviceCatalog } from '../domain/device/device-catalog.js';
import { PermissionAction } from '../domain/permission/permission-action.js';
import { PermissionName } from '../domain/permission/permission-name.js';
import type { PermissionSetter } from '../domain/permission/permission-setter.js';
import { lookUpBootedDevice, refuseOnPhysicalDevice } from './device-lookup.js';

export class SetPermission {
  constructor(
    private readonly catalogs: readonly DeviceCatalog[],
    private readonly setter: PermissionSetter,
  ) {}

  async execute(input: {
    readonly device: string;
    readonly appId: string;
    readonly permission: string;
    readonly action: string;
  }): Promise<{ app: { id: string }; permission: string; action: string }> {
    const device = await lookUpBootedDevice(this.catalogs, input.device);
    refuseOnPhysicalDevice(device, 'set_permission', 'Answer the permission prompt on the phone by hand, or ask the user.');
    const appId = AppId.parse(input.appId);
    const permission = PermissionName.parse(input.permission);
    const action = PermissionAction.parse(input.action);
    await this.setter.set(device, appId, permission, action);
    return { app: { id: appId }, permission, action };
  }
}
