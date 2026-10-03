import type { BootedDevice } from '../device/device.js';

export interface SavedScreenshot {
  readonly path: string;
  readonly sizeBytes: number;
}

export interface ScreenshotStore {
  save(device: BootedDevice, png: Uint8Array): Promise<SavedScreenshot>;
}
