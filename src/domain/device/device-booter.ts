import type { DeviceId } from './device-id.js';

export interface DeviceBooter {
  startEmulator(name: DeviceId): Promise<DeviceId>;
  waitUntilBooted(
    device: { readonly name: DeviceId; readonly serial: DeviceId },
    options: { readonly signal?: AbortSignal | undefined },
  ): Promise<void>;
}
