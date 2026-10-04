import type { DeviceCatalog } from '../domain/device/device-catalog.js';
import type { ScreenPoint } from '../domain/input/screen-point.js';
import type { ScreenTapper } from '../domain/input/screen-tapper.js';
import { Selector } from '../domain/ui/selector.js';
import { resolveTapTarget } from '../domain/ui/tap-target.js';
import type { UiElement } from '../domain/ui/ui-tree.js';
import type { UiTreeReader } from '../domain/ui/ui-tree-reader.js';
import { lookUpBootedDevice } from './device-lookup.js';

export interface TapElementInput {
  readonly device: string;
  readonly text?: string | undefined;
  readonly id?: string | undefined;
}

export interface TapElementResult {
  readonly element: UiElement;
  readonly screenPoint: ScreenPoint;
}

export class TapElement {
  constructor(
    private readonly catalogs: readonly DeviceCatalog[],
    private readonly reader: UiTreeReader,
    private readonly tapper: ScreenTapper,
  ) {}

  async execute(input: TapElementInput): Promise<TapElementResult> {
    const device = await lookUpBootedDevice(this.catalogs, input.device);
    const selector = Selector.parse({ text: input.text, id: input.id });
    const tree = await this.reader.read(device);
    const { element, screenPoint } = resolveTapTarget(tree, selector);
    await this.tapper.tap(device, screenPoint);
    const { bounds, text, type, id } = element;
    return { element: { bounds, text, type, id }, screenPoint: { x: screenPoint.x, y: screenPoint.y } };
  }
}
