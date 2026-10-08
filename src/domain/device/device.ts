import type { DeviceId } from './device-id.js';

type DeviceKind = {
  readonly platform: 'android' | 'ios';
  readonly type: 'emulator' | 'simulator' | 'physical';
};

export type RunningDevice = DeviceKind & {
  /** Undefined while the platform cannot report the Name yet (an emulator that is still starting). */
  readonly name: DeviceId | undefined;
  /** The free-text name the phone's owner gave it; shown to the agent, never used to build a command. */
  readonly displayName?: string;
  readonly address: DeviceId;
  readonly state: 'booted' | 'offline';
  /** Reached over the network rather than started by this server; boot and shutdown do not apply. */
  readonly remote?: true;
};

export type ShutDownDevice = DeviceKind & {
  readonly name: DeviceId;
  readonly state: 'shutdown';
};

export type Device = RunningDevice | ShutDownDevice;
export type BootedDevice = RunningDevice & { readonly state: 'booted' };
export type NamedRunningDevice = RunningDevice & { readonly name: DeviceId };

export function isRunning(device: Device): device is RunningDevice {
  return 'address' in device;
}

export function isRemote(device: Device): boolean {
  return isRunning(device) && device.remote === true;
}

export function isPhysical(device: Device): boolean {
  return device.type === 'physical';
}

export function canTakeAppCommands(device: Device): device is BootedDevice {
  return device.state === 'booted';
}

export function isNameKnown(device: Device): device is ShutDownDevice | NamedRunningDevice {
  return device.name !== undefined;
}

export function bootedAt(device: Device, address: DeviceId): BootedDevice {
  const booted: BootedDevice = { platform: device.platform, type: device.type, name: device.name, address, state: 'booted' };
  return isRemote(device) ? { ...booted, remote: true } : booted;
}

export function shutDown(device: NamedRunningDevice): ShutDownDevice {
  return { platform: device.platform, type: device.type, name: device.name, state: 'shutdown' };
}
