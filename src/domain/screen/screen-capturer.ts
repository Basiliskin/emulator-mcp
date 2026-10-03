import type { BootedDevice } from '../device/device.js';

export interface ScreenCapturer {
  capture(device: BootedDevice): Promise<Uint8Array>;
}
