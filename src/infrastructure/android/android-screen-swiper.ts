import type { BootedDevice } from '../../domain/device/device.js';
import type { ScreenPoint } from '../../domain/input/screen-point.js';
import type { ScreenSwiper } from '../../domain/input/screen-swiper.js';
import type { SwipeDuration } from '../../domain/input/swipe-duration.js';
import type { Adb } from './adb.js';

export class AndroidScreenSwiper implements ScreenSwiper {
  constructor(private readonly adb: Adb) {}

  async swipe(device: BootedDevice, from: ScreenPoint, to: ScreenPoint, durationMs: SwipeDuration): Promise<void> {
    const args = ['input', 'swipe', ...[from.x, from.y, to.x, to.y, durationMs].map(String)];
    const output = await this.adb.shell(device.address, args);
    if (output.exitCode !== 0) throw this.adb.commandFailed('adb shell input swipe', output);
  }
}
