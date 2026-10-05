import type { AppId } from '../../domain/app/app-id.js';
import type { AppPackageFile } from '../../domain/app/app-package-file.js';
import { DeviceId } from '../../domain/device/device-id.js';
import type { Host } from '../../domain/device/remote-host.js';
import { remoteAddress, type Port } from '../../domain/device/remote-port.js';
import { DomainError } from '../../domain/shared/errors.js';
import { CommandNotFoundError, type CommandOutput, type CommandRunner } from '../command/command-runner.js';
import type { CommandBytesOutput } from '../command/command-runner.js';
import { ConnectedNetworkDevices } from './connected-network-devices.js';

export interface AdbConfig {
  readonly adbPath: string;
  readonly commandTimeoutMs: number;
}

export interface ListedEmulator {
  readonly serial: DeviceId;
  readonly adbState: string;
}

export const NOT_READY_HINT = 'call device_boot and wait for it to return';

// Deliberately strict: exit 20, empty stdout and a single stderr line naming any one-word service.
const SERVICE_MISSING = /^cmd: Can't find service: \S+$/;

export class Adb {
  constructor(
    private readonly runner: CommandRunner,
    private readonly config: AdbConfig,
    private readonly connected: ConnectedNetworkDevices = new ConnectedNetworkDevices(),
  ) {}

  async listEmulators(): Promise<ListedEmulator[]> {
    return (await this.listRows())
      .filter((row) => row.serial.startsWith('emulator-') || this.connected.has(row.serial))
      .map((row) => ({ serial: DeviceId.parse(row.serial), adbState: row.adbState }));
  }

  /** Success is judged by the serial reaching the listing as `device`, never by what `adb connect` prints. */
  async connect(host: Host, port: Port): Promise<ListedEmulator> {
    const address = remoteAddress(host, port);
    await this.run(['connect', address]);
    const row = (await this.listRows()).find((listed) => listed.serial === address);
    if (row?.adbState !== 'device') {
      throw new DomainError(
        'DEVICE_UNREACHABLE',
        `Could not reach ${address}: adb does not list it as a device`,
        'Check that the host is up, the port is the container adb port, and the Mac can reach it, then call device_connect again.',
      );
    }
    return { serial: DeviceId.parse(row.serial), adbState: row.adbState };
  }

  private async listRows(): Promise<{ serial: string; adbState: string }[]> {
    const output = await this.run(['devices', '-l']);
    if (output.exitCode !== 0) throw this.commandFailed('adb devices -l', output);
    return parseAdbDevices(output.stdout);
  }

  async shell(serial: DeviceId, args: readonly string[]): Promise<CommandOutput> {
    const output = await this.run(['-s', serial, 'shell', ...args]);
    this.throwIfNotRunning(serial, output);
    if (
      output.exitCode === 20 &&
      output.stdout.trim() === '' &&
      SERVICE_MISSING.test(output.stderr.trim())
    ) {
      throw new DomainError('DEVICE_NOT_BOOTED', `Device ${serial} has not finished booting`, NOT_READY_HINT);
    }
    return output;
  }

  async install(serial: DeviceId, file: AppPackageFile, timeoutMs: number): Promise<CommandOutput> {
    const output = await this.run(['-s', serial, 'install', '-r', file], timeoutMs);
    this.throwIfNotRunning(serial, output);
    return output;
  }

  async uninstall(serial: DeviceId, app: AppId): Promise<CommandOutput> {
    const output = await this.run(['-s', serial, 'uninstall', app]);
    this.throwIfNotRunning(serial, output);
    if (
      output.exitCode === 20 &&
      output.stdout.trim() === '' &&
      SERVICE_MISSING.test(output.stderr.trim())
    ) {
      throw new DomainError('DEVICE_NOT_BOOTED', `Device ${serial} has not finished booting`, NOT_READY_HINT);
    }
    return output;
  }

  async execOut(serial: DeviceId, args: readonly string[]): Promise<Uint8Array> {
    const output = await this.runBytes(['-s', serial, 'exec-out', ...args]);
    const stderr = output.stderr.trim();
    // Shape recorded in screencap.device-not-running.summary.json
    if (output.exitCode === 255 && stderr === `error: device '${serial}' not found`) {
      throw new DomainError('DEVICE_NOT_BOOTED', `Device ${serial} is not running`, NOT_READY_HINT);
    }
    // Shape recorded in screencap.mid-boot.summary.json
    if (output.exitCode === 255 && stderr === 'error: device offline') {
      throw new DomainError('DEVICE_NOT_BOOTED', `Device ${serial} has not finished booting`, NOT_READY_HINT);
    }
    if (output.exitCode !== 0) throw this.bytesCommandFailed(['exec-out', ...args], output);
    return output.stdout;
  }

  console(serial: DeviceId, args: readonly string[]): Promise<CommandOutput> {
    return this.run(['-s', serial, 'emu', ...args]);
  }

  commandFailed(what: string, output: CommandOutput): DomainError {
    return new DomainError('COMMAND_FAILED', `${what} exited with code ${output.exitCode}: ${output.stderr.trim()}`);
  }

  private bytesCommandFailed(words: readonly string[], output: CommandBytesOutput): DomainError {
    return new DomainError(
      'COMMAND_FAILED',
      `adb ${words.join(' ')} exited with code ${output.exitCode}: ${output.stderr.trim()} (stdout ${output.stdout.byteLength} bytes)`,
    );
  }

  private throwIfNotRunning(serial: DeviceId, output: CommandOutput): void {
    if (output.stderr.trim() === `adb: device '${serial}' not found`) {
      throw new DomainError('DEVICE_NOT_BOOTED', `Device ${serial} is not running`, NOT_READY_HINT);
    }
  }

  private async run(args: readonly string[], timeoutMs: number = this.config.commandTimeoutMs): Promise<CommandOutput> {
    try {
      return await this.runner.run(this.config.adbPath, args, { timeoutMs });
    } catch (error) {
      if (error instanceof CommandNotFoundError) {
        throw new DomainError(
          'ADB_NOT_FOUND',
          `adb was not found at "${this.config.adbPath}"`,
          'Install Android platform-tools or set the adb path.',
        );
      }
      throw error;
    }
  }

  private async runBytes(args: readonly string[]): Promise<CommandBytesOutput> {
    try {
      return await this.runner.runBytes(this.config.adbPath, args, { timeoutMs: this.config.commandTimeoutMs });
    } catch (error) {
      if (error instanceof CommandNotFoundError) {
        throw new DomainError(
          'ADB_NOT_FOUND',
          `adb was not found at "${this.config.adbPath}"`,
          'Install Android platform-tools or set the adb path.',
        );
      }
      throw error;
    }
  }
}

function parseAdbDevices(stdout: string): { serial: string; adbState: string }[] {
  const rows: { serial: string; adbState: string }[] = [];
  for (const raw of stdout.split(/\r?\n/)) {
    const line = raw.trim();
    if (line === '' || line.startsWith('*') || line.startsWith('List of devices')) continue;
    const [serial, adbState] = line.split(/\s+/);
    if (serial !== undefined && adbState !== undefined) rows.push({ serial, adbState });
  }
  return rows;
}
