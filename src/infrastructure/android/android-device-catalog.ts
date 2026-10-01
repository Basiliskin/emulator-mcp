import { DeviceId } from '../../domain/device/device-id.js';
import type { DeviceCatalog } from '../../domain/device/device-catalog.js';
import type { Device } from '../../domain/device/device.js';
import { DomainError } from '../../domain/shared/errors.js';
import { CommandNotFoundError, type CommandOutput, type CommandRunner } from '../command/command-runner.js';
import { parseAdbDevices, parseAvdList, parseAvdName } from './adb-devices-parser.js';

export interface AndroidDeviceCatalogConfig {
  readonly adbPath: string;
  readonly emulatorPath: string;
  readonly commandTimeoutMs: number;
}

/**
 * Lists Android emulators. `name` is the AVD name and never changes across boot; `id` is the adb
 * serial while the emulator is running and the AVD name while it is shut down. Physical devices
 * (serials not starting with `emulator-`) are out of scope and skipped. A running emulator whose
 * AVD name cannot be read falls back to its serial as `name`.
 */
export class AndroidDeviceCatalog implements DeviceCatalog {
  constructor(
    private readonly runner: CommandRunner,
    private readonly config: AndroidDeviceCatalogConfig,
  ) {}

  async listDevices(): Promise<Device[]> {
    const running = await this.listRunning();
    const runningNames = new Set(running.map((device) => device.name));
    const shutdown = (await this.listAvdNames())
      .filter((name) => !runningNames.has(name))
      .map(
        (name): Device => ({
          id: DeviceId.parse(name),
          platform: 'android',
          name,
          state: 'shutdown',
          type: 'emulator',
        }),
      );
    return [...running, ...shutdown];
  }

  private async listRunning(): Promise<Device[]> {
    const output = await this.adb(['devices', '-l']);
    if (output.exitCode !== 0) throw commandFailed('adb devices -l', output);
    const rows = parseAdbDevices(output.stdout).filter((row) => row.serial.startsWith('emulator-'));
    return Promise.all(
      rows.map(
        async (row): Promise<Device> => ({
          id: DeviceId.parse(row.serial),
          platform: 'android',
          name: (await this.resolveAvdName(row.serial)) ?? row.serial,
          state: row.adbState === 'device' ? 'booted' : 'offline',
          type: 'emulator',
        }),
      ),
    );
  }

  private async resolveAvdName(serial: string): Promise<string | undefined> {
    try {
      const output = await this.adb(['-s', serial, 'emu', 'avd', 'name']);
      return output.exitCode === 0 ? parseAvdName(output.stdout) : undefined;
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

  private adb(args: readonly string[]): Promise<CommandOutput> {
    return runAdb(this.runner, this.config, args);
  }

  private options(): { readonly timeoutMs: number } {
    return { timeoutMs: this.config.commandTimeoutMs };
  }
}

export async function runAdb(
  runner: CommandRunner,
  config: { readonly adbPath: string; readonly commandTimeoutMs: number },
  args: readonly string[],
): Promise<CommandOutput> {
  try {
    return await runner.run(config.adbPath, args, { timeoutMs: config.commandTimeoutMs });
  } catch (error) {
    if (error instanceof CommandNotFoundError) {
      throw new DomainError(
        'ADB_NOT_FOUND',
        `adb was not found at "${config.adbPath}"`,
        'Install Android platform-tools or set the adb path.',
      );
    }
    throw error;
  }
}

export const commandFailed =(what: string, output: CommandOutput): DomainError =>
  new DomainError('COMMAND_FAILED', `${what} exited with code ${output.exitCode}: ${output.stderr.trim()}`);
