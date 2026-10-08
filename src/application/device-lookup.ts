import type { DeviceCatalog } from '../domain/device/device-catalog.js';
import { DeviceId } from '../domain/device/device-id.js';
import { canTakeAppCommands, isPhysical, isRunning, type BootedDevice, type Device } from '../domain/device/device.js';
import { DomainError } from '../domain/shared/errors.js';
import { nameOrAddress } from './device-dto.js';

export async function lookUpDevice(catalogs: readonly DeviceCatalog[], rawDevice: string): Promise<Device> {
  const id = DeviceId.parse(rawDevice);
  for (const catalog of catalogs) {
    for (const device of await catalog.listDevices()) {
      if (device.name === id || (isRunning(device) && device.address === id)) return device;
    }
  }
  throw new DomainError('DEVICE_NOT_FOUND', `No device named or addressed ${id}`, 'Call device_list to see available devices.');
}

export async function lookUpBootedDevice(catalogs: readonly DeviceCatalog[], rawDevice: string): Promise<BootedDevice> {
  const device = await lookUpDevice(catalogs, rawDevice);
  if (!canTakeAppCommands(device)) {
    throw new DomainError(
      'DEVICE_NOT_BOOTED',
      `Device ${nameOrAddress(device)} is not running`,
      'call device_boot first',
    );
  }
  return device;
}

export function refuseOnPhysicalDevice(device: Device, tool: string, hint: string): void {
  if (isPhysical(device)) {
    throw new DomainError('UNSUPPORTED_ON_PHYSICAL_DEVICE', `${tool} does not work on ${nameOrAddress(device)}, a Physical Device`, hint);
  }
}
