import type { AppId } from '../../domain/app/app-id.js';
import type { AppInspector } from '../../domain/app/app-inspector.js';
import type { BootedDevice } from '../../domain/device/device.js';
import type { Adb } from './adb.js';
import { parsePmPath } from './pm-path-parser.js';

export class AndroidAppInspector implements AppInspector {
  constructor(private readonly adb: Adb) {}

  async isInstalled(device: BootedDevice, app: AppId): Promise<boolean> {
    const output = await this.adb.shell(device.address, ['pm', 'path', app]);
    const result = parsePmPath(output);
    if (result === 'installed') return true;
    if (result === 'not-installed') return false;
    throw this.adb.commandFailed('adb shell pm path', output);
  }
}
