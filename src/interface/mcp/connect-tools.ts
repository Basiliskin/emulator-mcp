import { z } from 'zod';
import type { ConnectDevice } from '../../application/connect-device.js';
import { HOST_RULE } from '../../domain/device/remote-host.js';
import { PORT_RULE } from '../../domain/device/remote-port.js';
import { defineTool, type ToolDefinition } from './tool-definition.js';

const DEVICE_CONNECT_DESCRIPTION =
  'Connects to an Android emulator running elsewhere (for example in a Docker container) with `adb connect`, and registers it ' +
  'as a Remote Device. `host` is ' + `${HOST_RULE}; \`port\` is ${PORT_RULE}. ` +
  'Only Devices connected explicitly with this Tool are driven; unregistered network addresses and USB phones never appear in device_list. ' +
  'Returns `{ device }` with the Device Name (the AVD name when it can be read, otherwise its address) and its host:port address. ' +
  'The Device then works with the screen, UI and app Tools, using either the Name or the address as `device`. ' +
  'device_boot and device_shutdown do not apply to a Remote Device and are refused with DEVICE_NOT_MANAGED: its lifecycle belongs to whatever started it. ' +
  'It connects Android devices by host:port and cannot connect an iPhone; plug the phone in by USB. '+
  'Errors: INVALID_ARGUMENT, DEVICE_UNREACHABLE, COMMAND_TIMEOUT, COMMAND_FAILED, ADB_NOT_FOUND. The connection is held in memory and is lost when the server restarts.';

export interface ConnectToolUseCases {
  readonly connectDevice: Pick<ConnectDevice, 'execute'>;
}

export function connectTools(useCases: ConnectToolUseCases): ToolDefinition[] {
  return [
    defineTool({
      name: 'device_connect',
      description: DEVICE_CONNECT_DESCRIPTION,
      inputShape: { host: z.string(), port: z.union([z.number(), z.string()]) },
      run: (input) => useCases.connectDevice.execute({ host: input.host, port: input.port }),
    }),
  ];
}
