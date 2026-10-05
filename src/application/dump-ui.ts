import type { DeviceCatalog } from '../domain/device/device-catalog.js';
import type { UiTree } from '../domain/ui/ui-tree.js';
import type { UiTreeReader } from '../domain/ui/ui-tree-reader.js';
import { lookUpBootedDevice } from './device-lookup.js';

export interface DumpUiInput {
  readonly device: string;
}

export class DumpUi {
  constructor(
    private readonly catalogs: readonly DeviceCatalog[],
    private readonly reader: UiTreeReader,
  ) {}

  async execute(input: DumpUiInput): Promise<UiTree> {
    const device = await lookUpBootedDevice(this.catalogs, input.device);
    const { screenSize, elements } = await this.reader.read(device);
    return {
      screenSize,
      elements: elements.map(({ bounds, text, type, id }) => ({ bounds, text, type, id })),
    };
  }
}
