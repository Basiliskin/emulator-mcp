import type { AppDetails } from '../../domain/app/app-details.js';
import type { AppId } from '../../domain/app/app-id.js';
import type { AppInspector } from '../../domain/app/app-inspector.js';
import type { BootedDevice } from '../../domain/device/device.js';
import { DomainError } from '../../domain/shared/errors.js';
import { NOT_READY_HINT, type Adb } from './adb.js';
import { parseAppDetails } from './app-details-parser.js';
import { parsePmPath } from './pm-path-parser.js';

export class AndroidAppInspector implements AppInspector {
  constructor(private readonly adb: Adb) {}

  async inspect(device: BootedDevice, app: AppId): Promise<AppDetails | undefined> {
    const pm = await this.adb.shell(device.address, ['pm', 'path', app]);
    const installed = parsePmPath(pm);
    if (installed === 'not-installed') return undefined;
    if (installed === 'error') throw this.adb.commandFailed('adb shell pm path', pm);

    const dump = await this.adb.shell(device.address, ['dumpsys', 'package', app]);
    const stderr = dump.stderr.trim();
    // Shapes recorded in dumpsys-package.mid-boot-offline and dumpsys-package.mid-boot-no-service; Adb.shell maps neither
    const offline = dump.exitCode === 1 && stderr === 'adb: device offline';
    const noService = dump.exitCode === 0 && dump.stdout.trim() === '';
    if (offline || noService) {
      throw new DomainError('DEVICE_NOT_BOOTED', `Device ${device.address} has not finished booting`, NOT_READY_HINT);
    }
    if (dump.exitCode !== 0) throw this.adb.commandFailed('adb shell dumpsys package', dump);
    return parseAppDetails(dump.stdout, app);
  }
}
