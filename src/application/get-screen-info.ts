import type { DeviceCatalog } from '../domain/device/device-catalog.js';
import type { ForegroundAppReader } from '../domain/screen/foreground-app-reader.js';
import { screenSignalOf } from '../domain/screen/screen-signal.js';
import type { UiTreeReader } from '../domain/ui/ui-tree-reader.js';
import { lookUpBootedDevice } from './device-lookup.js';

export interface GetScreenInfoInput {
  readonly device: string;
}

export interface ScreenInfo {
  readonly package: string | null;
  readonly activity: string | null;
  readonly screen_signal: string;
}

export class GetScreenInfo {
  constructor(
    private readonly catalogs: readonly DeviceCatalog[],
    private readonly uiTreeReader: UiTreeReader,
    private readonly foregroundAppReader: ForegroundAppReader,
  ) {}

  async execute(input: GetScreenInfoInput): Promise<ScreenInfo> {
    const device = await lookUpBootedDevice(this.catalogs, input.device);
    const app = await this.foregroundAppReader.read(device);
    const screenSignal = screenSignalOf(await this.uiTreeReader.read(device));
    return { package: app?.package ?? null, activity: app?.activity ?? null, screen_signal: screenSignal };
  }
}
