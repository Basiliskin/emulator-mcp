import type { DeviceId } from './device-id.js';

export type Device = {
  readonly id: DeviceId;
  readonly platform: 'android' | 'ios';
  /**
   * Stable identity across boot; `id` may change. An Android emulator's id is its adb serial
   * while running and its AVD name while shut down, but `name` stays the AVD name in both
   * states. For iOS it will be the simulator name.
   */
  readonly name: string;
  readonly state: 'booted' | 'shutdown' | 'offline';
  readonly type: 'emulator' | 'simulator';
};
