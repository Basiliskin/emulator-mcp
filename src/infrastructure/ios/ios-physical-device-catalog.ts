import { DeviceId } from '../../domain/device/device-id.js';
import type { DeviceCatalog } from '../../domain/device/device-catalog.js';
import type { Device } from '../../domain/device/device.js';
import { DomainError } from '../../domain/shared/errors.js';
import { CommandNotFoundError, type CommandRunner } from '../command/command-runner.js';
import { parseDevicectlDevices } from './devicectl-parser.js';

const DEVICECTL_ARGS = ['devicectl', 'list', 'devices', '--quiet', '--json-output', '-'] as const;
const LIST_TIMEOUT_MS = 15_000;

/**
 * Lists iPhones that are connected over USB or the local network, using Xcode's devicectl. A machine without Xcode lists none.
 * Booted means connected; whether the phone is locked cannot be read without an Appium session.
 */
export class IosPhysicalDeviceCatalog implements DeviceCatalog {
  constructor(private readonly runner: CommandRunner) {}

  async listDevices(): Promise<Device[]> {
    const stdout = await this.readDeviceList();
    if (stdout === undefined) return [];
    return parseDevicectlDevices(stdout).flatMap((phone): Device[] => {
      const address = parseUdid(phone.udid);
      if (address === undefined) return [];
      return [
        {
          platform: 'ios',
          type: 'physical',
          name: undefined,
          displayName: phone.name ?? phone.marketingName ?? phone.udid,
          address,
          state: 'booted',
        },
      ];
    });
  }

  private async readDeviceList(): Promise<string | undefined> {
    try {
      const output = await this.runner.run('xcrun', DEVICECTL_ARGS, { timeoutMs: LIST_TIMEOUT_MS });
      if (output.exitCode !== 0) {
        throw new DomainError(
          'COMMAND_FAILED',
          `xcrun devicectl list devices exited with code ${output.exitCode}`,
          'Run "xcrun devicectl list devices" in a terminal to see why; Xcode must be installed and its license accepted.',
        );
      }
      return output.stdout;
    } catch (error) {
      if (error instanceof CommandNotFoundError) return undefined;
      throw error;
    }
  }
}

const parseUdid = (udid: string): DeviceId | undefined => {
  try {
    return DeviceId.parse(udid);
  } catch (error) {
    if (error instanceof DomainError) return undefined;
    throw error;
  }
};
