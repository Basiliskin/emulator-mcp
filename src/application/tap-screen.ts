import type { DeviceCatalog } from '../domain/device/device-catalog.js';
import type { ScreenTapper } from '../domain/input/screen-tapper.js';
import { ImagePoint, parseSize, toScreenPoint, type ScreenPoint } from '../domain/input/screen-point.js';
import { lookUpBootedDevice } from './device-lookup.js';

export interface TapScreenInput {
  readonly device: string;
  readonly x: number;
  readonly y: number;
  readonly imageWidth: number;
  readonly imageHeight: number;
  readonly screenWidth: number;
  readonly screenHeight: number;
}

export class TapScreen {
  constructor(
    private readonly catalogs: readonly DeviceCatalog[],
    private readonly tapper: ScreenTapper,
  ) {}

  async execute(input: TapScreenInput): Promise<{ imagePoint: ImagePoint; screenPoint: ScreenPoint }> {
    const device = await lookUpBootedDevice(this.catalogs, input.device);
    const imageSize = parseSize('image', input.imageWidth, input.imageHeight);
    const screenSize = parseSize('screen', input.screenWidth, input.screenHeight);
    const imagePoint = ImagePoint.parse(input.x, input.y, imageSize);
    const screenPoint = toScreenPoint(imagePoint, imageSize, screenSize);
    await this.tapper.tap(device, screenPoint);
    return { imagePoint, screenPoint };
  }
}
