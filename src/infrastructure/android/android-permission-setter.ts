import type { AppId } from '../../domain/app/app-id.js';
import type { BootedDevice } from '../../domain/device/device.js';
import type { PermissionAction } from '../../domain/permission/permission-action.js';
import type { PermissionName } from '../../domain/permission/permission-name.js';
import type { PermissionSetter } from '../../domain/permission/permission-setter.js';
import { DomainError } from '../../domain/shared/errors.js';
import type { CommandOutput } from '../command/command-runner.js';
import type { Adb } from './adb.js';
import { parsePmPermission } from './pm-permission-parser.js';

const MAX_MESSAGE_LINE = 200;

export class AndroidPermissionSetter implements PermissionSetter {
  constructor(private readonly adb: Adb) {}

  async set(device: BootedDevice, app: AppId, permission: PermissionName, action: PermissionAction): Promise<void> {
    const output = await this.adb.shell(device.address, ['pm', action, app, permission]);
    const outcome = parsePmPermission(output);
    if (outcome === 'accepted') return;
    if (outcome === 'not-installed') {
      throw new DomainError(
        'APP_NOT_INSTALLED',
        `App ${app} is not installed on ${device.address}`,
        'Install it with app_install, or check with app_info.',
      );
    }
    if (outcome === 'unknown-permission') {
      throw new DomainError(
        'INVALID_ARGUMENT',
        `Unknown permission: ${permission}`,
        'Use a fully qualified permission name the device knows, e.g. android.permission.CAMERA.',
      );
    }
    throw new DomainError('COMMAND_FAILED', failureMessage(action, output));
  }
}

function failureMessage(action: PermissionAction, output: CommandOutput): string {
  const prefix = `adb shell pm ${action} exited with code ${output.exitCode}`;
  const line = firstMessageLine(output.stderr) ?? firstMessageLine(output.stdout);
  return line === undefined ? prefix : `${prefix}: ${line.slice(0, MAX_MESSAGE_LINE)}`;
}

function firstMessageLine(text: string): string | undefined {
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find((line) => line !== '' && !line.startsWith('at '));
}
