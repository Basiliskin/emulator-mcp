import type { DeviceCatalog } from '../domain/device/device-catalog.js';
import type { Device } from '../domain/device/device.js';
import type { DeviceId } from '../domain/device/device-id.js';
import { DomainError } from '../domain/shared/errors.js';

export async function findDevice(catalogs: readonly DeviceCatalog[], id: DeviceId): Promise<Device> {
  for (const catalog of catalogs) {
    for (const device of await catalog.listDevices()) {
      if (device.name === id || device.id === id) return device;
    }
  }
  throw new DomainError('DEVICE_NOT_FOUND', `No device named or addressed ${id}`, 'Call device_list to see available devices.');
}
