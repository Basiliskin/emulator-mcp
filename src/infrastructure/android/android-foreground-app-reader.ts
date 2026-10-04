import type { BootedDevice } from '../../domain/device/device.js';
import type { ForegroundApp, ForegroundAppReader } from '../../domain/screen/foreground-app-reader.js';
import { DomainError } from '../../domain/shared/errors.js';
import { NOT_READY_HINT, type Adb } from './adb.js';
import { parseDumpsysFocus } from './dumpsys-focus-parser.js';

export class AndroidForegroundAppReader implements ForegroundAppReader {
  constructor(private readonly adb: Adb) {}

  async read(device: BootedDevice): Promise<ForegroundApp> {
    const output = await this.adb.shell(device.address, ['dumpsys', 'window']);
    const stderr = output.stderr.trim();
    // Shapes recorded in dumpsys-window.mid-boot-offline, -closed and -no-service; Adb.shell maps none of them
    const offline = output.exitCode === 1 && (stderr === 'adb: device offline' || stderr === 'error: closed');
    const noService = output.exitCode === 0 && output.stdout === '' && stderr.includes("Can't find service");
    if (offline || noService) {
      throw new DomainError('DEVICE_NOT_BOOTED', `Device ${device.address} has not finished booting`, NOT_READY_HINT);
    }
    if (output.exitCode !== 0) throw this.adb.commandFailed('adb shell dumpsys window', output);
    return parseDumpsysFocus(output.stdout);
  }
}
