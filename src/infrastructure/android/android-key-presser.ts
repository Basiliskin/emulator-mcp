import type { BootedDevice } from '../../domain/device/device.js';
import type { Key } from '../../domain/input/key.js';
import type { KeyPresser } from '../../domain/input/key-presser.js';
import type { Adb } from './adb.js';

const KEY_CODES: Record<Key, string> = {
  back: '4',
  home: '3',
  enter: '66',
  delete: '67',
  app_switch: '187',
  power: '26',
  volume_up: '24',
  volume_down: '25',
};

export class AndroidKeyPresser implements KeyPresser {
  constructor(private readonly adb: Adb) {}

  async press(device: BootedDevice, key: Key): Promise<void> {
    const output = await this.adb.shell(device.address, ['input', 'keyevent', KEY_CODES[key]]);
    // input keyevent is silent and exits 0 for every code, so only the exit code can fail.
    if (output.exitCode !== 0) throw this.adb.commandFailed('adb shell input keyevent', output);
  }
}
