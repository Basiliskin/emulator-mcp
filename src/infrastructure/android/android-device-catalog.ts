import { DeviceId } from '../../domain/device/device-id.js';
import type { DeviceCatalog } from '../../domain/device/device-catalog.js';
import type { Device, RunningDevice } from '../../domain/device/device.js';
import { DomainError } from '../../domain/shared/errors.js';
import { CommandNotFoundError, type CommandOutput, type CommandRunner } from '../command/command-runner.js';
import type { Adb } from './adb.js';
import { parseAvdList, parseAvdName } from './avd-name-parser.js';
import { ConnectedNetworkDevices } from './connected-network-devices.js';

const AVD_NAME_PROPERTY = 'ro.boot.qemu.avd_name';

export interface AndroidDeviceCatalogConfig {
  readonly emulatorPath: string;
  readonly commandTimeoutMs: number;
}

/**
 * Lists Android emulators and explicitly connected network devices. A running device has an Address
 * (its adb serial) and a Name (its AVD name) that is absent while the AVD name cannot be read; a
 * shut-down AVD has only a Name. A network device's Name comes from an AVD-name property, which is
 * unproven against a real container. Other physical devices are out of scope and skipped.
 */
export class AndroidDeviceCatalog implements DeviceCatalog {
  constructor(
    private readonly runner: CommandRunner,
    private readonly adb: Adb,
    private readonly config: AndroidDeviceCatalogConfig,
    private readonly connected: ConnectedNetworkDevices = new ConnectedNetworkDevices(),
  ) {}

  async listDevices(): Promise<Device[]> {
    const running = await this.listRunning();
    const runningNames = new Set(running.flatMap((device) => (device.name === undefined ? [] : [device.name])));
    const shutdown = (await this.listAvdNames())
      .map((name) => DeviceId.parse(name))
      .filter((name) => !runningNames.has(name))
      .map((name): Device => ({ platform: 'android', type: 'emulator', name, state: 'shutdown' }));
    return [...running, ...shutdown];
  }

  private async listRunning(): Promise<RunningDevice[]> {
    const rows = await this.adb.listEmulators();
    return Promise.all(
      rows.map(
        async (row): Promise<RunningDevice> => {
          const remote = this.connected.has(row.serial);
          return {
            platform: 'android',
            type: 'emulator',
            name: remote ? await this.readAvdNameProperty(row.serial) : await this.resolveAvdName(row.serial),
            address: row.serial,
            state: row.adbState === 'device' ? 'booted' : 'offline',
            ...(remote ? { remote: true } : {}),
          };
        },
      ),
    );
  }

  private async resolveAvdName(serial: DeviceId): Promise<DeviceId | undefined> {
    try {
      const output = await this.adb.console(serial, ['avd', 'name']);
      const name = output.exitCode === 0 ? parseAvdName(output.stdout) : undefined;
      return name === undefined ? undefined : DeviceId.parse(name);
    } catch (error) {
      if (error instanceof DomainError && error.code === 'COMMAND_TIMEOUT') return undefined;
      throw error;
    }
  }

  private async readAvdNameProperty(serial: DeviceId): Promise<DeviceId | undefined> {
    try {
      const output = await this.adb.shell(serial, ['getprop', AVD_NAME_PROPERTY]);
      const name = output.exitCode === 0 ? output.stdout.trim() : '';
      return name === '' ? undefined : DeviceId.parse(name);
    } catch (error) {
      if (error instanceof DomainError && error.code === 'COMMAND_TIMEOUT') return undefined;
      throw error;
    }
  }

  private async listAvdNames(): Promise<string[]> {
    try {
      const output = await this.runner.run(this.config.emulatorPath, ['-list-avds'], this.options());
      if (output.exitCode !== 0) throw commandFailed('emulator -list-avds', output);
      return parseAvdList(output.stdout);
    } catch (error) {
      if (error instanceof CommandNotFoundError) return [];
      throw error;
    }
  }

  private options(): { readonly timeoutMs: number } {
    return { timeoutMs: this.config.commandTimeoutMs };
  }
}

const commandFailed = (what: string, output: CommandOutput): DomainError =>
  new DomainError('COMMAND_FAILED', `${what} exited with code ${output.exitCode}: ${output.stderr.trim()}`);
