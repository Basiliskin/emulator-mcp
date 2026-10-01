import type { Device } from './device.js';

export interface DeviceCatalog {
  listDevices(): Promise<Device[]>;
}
