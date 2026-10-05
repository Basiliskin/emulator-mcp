import type { RunningDevice } from './device.js';
import type { Host } from './remote-host.js';
import type { Port } from './remote-port.js';

export interface DeviceConnector {
  connect(host: Host, port: Port): Promise<RunningDevice>;
}
