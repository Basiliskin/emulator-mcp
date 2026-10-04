import type { DeviceCatalog } from '../domain/device/device-catalog.js';
import type { ScreenSwiper } from '../domain/input/screen-swiper.js';
import { ImagePoint, parseSize, toScreenPoint, type ScreenPoint } from '../domain/input/screen-point.js';
import { SwipeDuration } from '../domain/input/swipe-duration.js';
import { lookUpBootedDevice } from './device-lookup.js';

export interface SwipeScreenInput {
  readonly device: string;
  readonly startX: number;
  readonly startY: number;
  readonly endX: number;
  readonly endY: number;
  readonly imageWidth: number;
  readonly imageHeight: number;
  readonly screenWidth: number;
  readonly screenHeight: number;
  readonly durationMs?: number;
}

export class SwipeScreen {
  constructor(
    private readonly catalogs: readonly DeviceCatalog[],
    private readonly swiper: ScreenSwiper,
  ) {}

  async execute(input: SwipeScreenInput): Promise<{ from: ScreenPoint; to: ScreenPoint; durationMs: number }> {
    const device = await lookUpBootedDevice(this.catalogs, input.device);
    const imageSize = parseSize('image', input.imageWidth, input.imageHeight);
    const screenSize = parseSize('screen', input.screenWidth, input.screenHeight);
    const start = ImagePoint.parse(input.startX, input.startY, imageSize);
    const end = ImagePoint.parse(input.endX, input.endY, imageSize);
    const durationMs = SwipeDuration.parse(input.durationMs);
    const from = toScreenPoint(start, imageSize, screenSize);
    const to = toScreenPoint(end, imageSize, screenSize);
    await this.swiper.swipe(device, from, to, durationMs);
    return { from, to, durationMs };
  }
}
