import type { DeviceCatalog } from '../domain/device/device-catalog.js';
import { MaxWidth, type PixelSize } from '../domain/screen/max-width.js';
import type { ScreenCapturer } from '../domain/screen/screen-capturer.js';
import type { ScreenshotShrinker } from '../domain/screen/screenshot-shrinker.js';
import type { ScreenshotStore } from '../domain/screen/screenshot-store.js';
import { DomainError } from '../domain/shared/errors.js';
import { lookUpBootedDevice } from './device-lookup.js';
import { prepareInlineImage, type InlineImage } from './inline-image.js';

export interface TakenScreenshot {
  readonly screenshot: { path: string; sizeBytes: number; shownSize: PixelSize; screenSize: PixelSize };
  readonly png: Uint8Array;
}

export class TakeScreenshot {
  constructor(
    private readonly catalogs: readonly DeviceCatalog[],
    private readonly capturer: ScreenCapturer,
    private readonly store: ScreenshotStore,
    private readonly shrinker: ScreenshotShrinker,
  ) {}

  // With maxWidth omitted the returned bytes are the captured bytes (same object, no re-encode) and path and
  // sizeBytes are unchanged, plus shownSize and screenSize on every success; those need the PNG header, so an
  // unreadable header fails the call even then — after the full-size file is already saved.
  async execute(input: { readonly device: string; readonly maxWidth?: number | undefined }): Promise<TakenScreenshot> {
    const maxWidth = input.maxWidth === undefined ? undefined : MaxWidth.parse(input.maxWidth);
    const device = await lookUpBootedDevice(this.catalogs, input.device);
    const captured = await this.capturer.capture(device);
    const { path, sizeBytes } = await this.store.save(device, captured);
    const inline = await this.prepareAfterSave(captured, maxWidth);
    return { screenshot: { path, sizeBytes, shownSize: inline.shownSize, screenSize: inline.screenSize }, png: inline.png };
  }

  private async prepareAfterSave(captured: Uint8Array, maxWidth: MaxWidth | undefined): Promise<InlineImage> {
    try {
      return await prepareInlineImage(captured, maxWidth, this.shrinker);
    } catch (error) {
      if (!(error instanceof DomainError) || error.code !== 'SCREENSHOT_FAILED') throw error;
      const retry = maxWidth === undefined ? 'call again' : 'call again without max_width to get the image';
      throw new DomainError(
        'SCREENSHOT_FAILED',
        error.message,
        `The full-size Screenshot file was saved in the screenshots folder; ${retry}.`,
      );
    }
  }
}
