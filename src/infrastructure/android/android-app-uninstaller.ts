import type { AppId } from '../../domain/app/app-id.js';
import type { AppUninstaller } from '../../domain/app/app-uninstaller.js';
import type { BootedDevice } from '../../domain/device/device.js';
import { DomainError } from '../../domain/shared/errors.js';
import type { Adb } from './adb.js';
import { parseAdbUninstall } from './adb-uninstall-parser.js';

export class AndroidAppUninstaller implements AppUninstaller {
  constructor(private readonly adb: Adb) {}

  async uninstall(device: BootedDevice, app: AppId): Promise<void> {
    const output = await this.adb.uninstall(device.address, app);
    const result = parseAdbUninstall(output);
    if (result === 'uninstalled') return;
    if (result === 'not-installed') {
      throw new DomainError(
        'APP_NOT_INSTALLED',
        `App ${app} is not installed on ${device.address}`,
        'Check with app_info; if it reports the app installed, the device refused to remove it.',
      );
    }
    const reason = output.stderr.trim() !== '' ? output.stderr.trim() : output.stdout.trim();
    throw new DomainError('COMMAND_FAILED', `adb uninstall exited with code ${output.exitCode}: ${reason}`);
  }
}
