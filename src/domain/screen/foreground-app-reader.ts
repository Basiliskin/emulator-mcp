import type { BootedDevice } from '../device/device.js';

export type ForegroundApp = { readonly package: string; readonly activity: string | null } | null;

export interface ForegroundAppReader {
  read(device: BootedDevice): Promise<ForegroundApp>;
}
