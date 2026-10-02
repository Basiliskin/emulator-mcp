import type { AppDataClearer } from '../../domain/app/app-data-clearer.js';
import type { AppId } from '../../domain/app/app-id.js';
import type { BootedDevice } from '../../domain/device/device.js';
import { DomainError } from '../../domain/shared/errors.js';
import type { Adb } from './adb.js';
import { parsePmClear } from './pm-clear-parser.js';

export class AndroidAppDataClearer implements AppDataClearer {
  constructor(private readonly adb: Adb) {}

  async clearData(device: BootedDevice, app: AppId): Promise<void> {
    const output = await this.adb.shell(device.address, ['pm', 'clear', app]);
    const result = parsePmClear(output);
    if (result === 'cleared') return;
    if (result === 'not-installed') {
      throw new DomainError(
        'APP_NOT_INSTALLED',
        `App ${app} is not installed on ${device.address}`,
        'Install it with app_install, or check with app_info.',
      );
    }
    throw this.adb.commandFailed('adb shell pm clear', output);
  }
}
