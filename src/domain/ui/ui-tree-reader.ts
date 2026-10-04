import type { BootedDevice } from '../device/device.js';
import type { UiTree } from './ui-tree.js';

export interface UiTreeReader {
  read(device: BootedDevice): Promise<UiTree>;
}
