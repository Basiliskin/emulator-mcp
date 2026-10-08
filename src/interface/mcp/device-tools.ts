import { z } from 'zod';
import type { BootDevice } from '../../application/boot-device.js';
import type { GetDeviceStatus } from '../../application/get-device-status.js';
import type { ListDevices } from '../../application/list-devices.js';
import type { ShutdownDevice } from '../../application/shutdown-device.js';
import { defineTool, type ToolDefinition } from './tool-definition.js';

const DEVICE_LIST_DESCRIPTION =
  'Lists Android emulators and the connected iPhone (iOS simulators to follow). A running emulator\'s `id` is its adb serial ' +
  "(e.g. emulator-5554); a shut-down emulator's `id` is its AVD name. `name` is the AVD name in both " +
  'cases and stays the same across boot, so use `name` to match an entry before and after boot. ' +
  "A Physical Device (`type` is 'physical') has its UDID as `id` and the name its owner gave it as `name`; " +
  'it is never booted or shut down by this server. Other Tools do not accept a Physical Device yet.';

const DEVICE_BOOT_DESCRIPTION =
  'Boots an Android emulator and waits until it has finished booting. `device` is the AVD name or adb serial. ' +
  'May take up to 120 s; if your client times out, call device_boot again or device_status — a second emulator ' +
  'is never started. Returns the booted device. On a Physical Device (an iPhone) it is refused with UNSUPPORTED_ON_PHYSICAL_DEVICE.';

const DEVICE_STATUS_DESCRIPTION =
  'Reports the current state of one device by AVD name, adb serial or, for a Physical Device, UDID. `booted` means adb reports the device ' +
  'online; only device_boot waits for boot completion. For a Physical Device `booted` means connected (by USB or the local network), not unlocked.';

const DEVICE_SHUTDOWN_DESCRIPTION =
  'Stops a running Android emulator and waits until it is gone. `device` is the AVD name or adb serial. ' +
  'Succeeds without doing anything if the device is already shut down. Returns the device in state `shutdown`. On a Physical Device (an iPhone) it is refused with UNSUPPORTED_ON_PHYSICAL_DEVICE.';

export interface DeviceToolUseCases {
  readonly listDevices: Pick<ListDevices, 'execute'>;
  readonly bootDevice: Pick<BootDevice, 'execute'>;
  readonly getDeviceStatus: Pick<GetDeviceStatus, 'execute'>;
  readonly shutdownDevice: Pick<ShutdownDevice, 'execute'>;
}

export function deviceTools(useCases: DeviceToolUseCases): ToolDefinition[] {
  return [
    defineTool({
      name: 'device_list',
      description: DEVICE_LIST_DESCRIPTION,
      inputShape: {},
      run: () => useCases.listDevices.execute(),
    }),
    defineTool({
      name: 'device_boot',
      description: DEVICE_BOOT_DESCRIPTION,
      inputShape: { device: z.string() },
      run: (input, { signal }) => useCases.bootDevice.execute({ device: input.device }, { signal }),
    }),
    defineTool({
      name: 'device_status',
      description: DEVICE_STATUS_DESCRIPTION,
      inputShape: { device: z.string() },
      run: (input) => useCases.getDeviceStatus.execute({ device: input.device }),
    }),
    defineTool({
      name: 'device_shutdown',
      description: DEVICE_SHUTDOWN_DESCRIPTION,
      inputShape: { device: z.string() },
      run: (input) => useCases.shutdownDevice.execute({ device: input.device }),
    }),
  ];
}
