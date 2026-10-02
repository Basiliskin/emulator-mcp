import type { AppId } from '../../domain/app/app-id.js';
import type { AppLauncher } from '../../domain/app/app-launcher.js';
import type { BootedDevice } from '../../domain/device/device.js';
import { DomainError } from '../../domain/shared/errors.js';
import type { Adb } from './adb.js';
import { parseMonkeyLaunch } from './monkey-launch-parser.js';

export class AndroidAppLauncher implements AppLauncher {
  constructor(private readonly adb: Adb) {}

  async launch(device: BootedDevice, app: AppId): Promise<void> {
    const output = await this.adb.shell(device.address, [
      'monkey',
      '-p',
      app,
      '-c',
      'android.intent.category.LAUNCHER',
      '1',
    ]);
    const result = parseMonkeyLaunch(output);
    if (result === 'launched') return;
    // Not installed comes straight from monkey's output with no pm check first, so an installed app
    // without a launcher activity probably lands here too; the hint says so.
    if (result === 'not-installed') {
      throw new DomainError(
        'APP_NOT_INSTALLED',
        `App ${app} is not installed on ${device.address}`,
        'The app is not installed or has no launcher activity; check with app_info.',
      );
    }
    // Exit 137 (killed) is read as "still booting" on the strength of the single mid-boot capture.
    if (result === 'not-booted') {
      throw new DomainError(
        'DEVICE_NOT_BOOTED',
        `Device ${device.address} has not finished booting`,
        'call device_boot and wait for it to return',
      );
    }
    throw this.adb.commandFailed('adb shell monkey', output);
  }
}
