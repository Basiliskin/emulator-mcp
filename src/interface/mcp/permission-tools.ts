import { z } from 'zod';
import type { SetPermission } from '../../application/set-permission.js';
import { PERMISSION_ACTIONS } from '../../domain/permission/permission-action.js';
import { defineTool, type ToolDefinition } from './tool-definition.js';

const SET_PERMISSION_DESCRIPTION =
  'Grants or revokes one runtime permission for an installed app on a booted Android device. On a Physical Device (an iPhone) it is refused with UNSUPPORTED_ON_PHYSICAL_DEVICE. `device` is the AVD ' +
  'name or adb serial; `appId` is the app\'s package name; `permission` is a fully qualified permission name such ' +
  `as android.permission.CAMERA; \`action\` is one of: ${PERMISSION_ACTIONS.join(', ')}. Returns ` +
  '`{ app: { id }, permission, action }`. Success means the device accepted the command, not that the permission ' +
  'is now granted: a permission the app does not declare is accepted silently and nothing changes. Revoking a ' +
  'permission can stop a running app. Errors: INVALID_ARGUMENT (malformed permission name or unknown action), ' +
  'DEVICE_NOT_FOUND, APP_NOT_INSTALLED, COMMAND_FAILED, COMMAND_TIMEOUT, ADB_NOT_FOUND, and DEVICE_NOT_BOOTED on a ' +
  'shut-down or still-booting device — call device_boot, then retry.';

export interface PermissionToolUseCases {
  readonly setPermission: Pick<SetPermission, 'execute'>;
}

export function permissionTools(useCases: PermissionToolUseCases): ToolDefinition[] {
  return [
    defineTool({
      name: 'set_permission',
      description: SET_PERMISSION_DESCRIPTION,
      inputShape: { device: z.string(), appId: z.string(), permission: z.string(), action: z.string() },
      run: (input) =>
        useCases.setPermission.execute({
          device: input.device,
          appId: input.appId,
          permission: input.permission,
          action: input.action,
        }),
    }),
  ];
}
