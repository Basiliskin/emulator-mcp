import type { BootedDevice } from '../../domain/device/device.js';
import type { ScreenPoint } from '../../domain/input/screen-point.js';
import type { ScreenTapper } from '../../domain/input/screen-tapper.js';
import type { Adb } from './adb.js';

export class AndroidScreenTapper implements ScreenTapper {
  constructor(private readonly adb: Adb) {}

  async tap(device: BootedDevice, point: ScreenPoint): Promise<void> {
    const output = await this.adb.shell(device.address, ['input', 'tap', String(point.x), String(point.y)]);
    if (output.exitCode !== 0) throw this.adb.commandFailed('adb shell input tap', output);
  }
}
