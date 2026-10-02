import type { AppId } from '../../domain/app/app-id.js';
import type { AppTerminator } from '../../domain/app/app-terminator.js';
import type { BootedDevice } from '../../domain/device/device.js';
import type { Adb } from './adb.js';

export class AndroidAppTerminator implements AppTerminator {
  constructor(private readonly adb: Adb) {}

  async terminate(device: BootedDevice, app: AppId): Promise<void> {
    const output = await this.adb.shell(device.address, ['am', 'force-stop', app]);
    // force-stop is silent and exits 0 whether or not the app is installed or running.
    if (output.exitCode !== 0) throw this.adb.commandFailed('adb shell am force-stop', output);
  }
}
