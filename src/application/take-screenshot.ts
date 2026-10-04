import type { DeviceCatalog } from '../domain/device/device-catalog.js';
import type { ScreenCapturer } from '../domain/screen/screen-capturer.js';
import type { ScreenshotStore } from '../domain/screen/screenshot-store.js';
import { lookUpBootedDevice } from './device-lookup.js';

export class TakeScreenshot {
  constructor(
    private readonly catalogs: readonly DeviceCatalog[],
    private readonly capturer: ScreenCapturer,
    private readonly store: ScreenshotStore,
  ) {}

  async execute(input: { readonly device: string }): Promise<{ screenshot: { path: string; sizeBytes: number }; png: Uint8Array }> {
    const device = await lookUpBootedDevice(this.catalogs, input.device);
    const png = await this.capturer.capture(device);
    const { path, sizeBytes } = await this.store.save(device, png);
    return { screenshot: { path, sizeBytes }, png };
  }
}
