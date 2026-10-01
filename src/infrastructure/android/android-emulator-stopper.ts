import type { DeviceId } from '../../domain/device/device-id.js';
import type { DeviceStopper } from '../../domain/device/device-stopper.js';
import { DomainError } from '../../domain/shared/errors.js';
import type { CommandRunner } from '../command/command-runner.js';
import type { EmulatorProcess, EmulatorProcessRegistry } from '../process/emulator-process-registry.js';
import { parseAdbDevices } from './adb-devices-parser.js';
import { commandFailed, runAdb } from './android-device-catalog.js';

export interface AndroidEmulatorStopperConfig {
  readonly runner: CommandRunner;
  readonly registry: EmulatorProcessRegistry;
  readonly adbPath: string;
  readonly commandTimeoutMs: number;
  readonly shutdownTimeoutMs: number;
  readonly pollIntervalMs: number;
  readonly sleep: (ms: number) => Promise<void>;
  readonly now: () => number;
}

const NO_SUCH_EMULATOR = /could not connect to TCP port/;

export class AndroidEmulatorStopper implements DeviceStopper {
  constructor(private readonly config: AndroidEmulatorStopperConfig) {}

  async shutDown(device: { readonly name: DeviceId; readonly serial: DeviceId }): Promise<void> {
    const tracked = this.config.registry.findByName(device.name);
    const owned = tracked?.serial === device.serial ? tracked : undefined;
    const deadline = this.config.now() + this.config.shutdownTimeoutMs;

    await this.sendKill(device.serial);
    await this.waitUntilUnlisted(device.serial, deadline);
    if (owned) await this.waitUntilExited(owned, device.serial, deadline);
  }

  private async sendKill(serial: DeviceId): Promise<void> {
    const output = await runAdb(this.config.runner, this.config, ['-s', serial, 'emu', 'kill']);
    if (output.exitCode === 0) return;
    if (NO_SUCH_EMULATOR.test(output.stderr)) return;
    throw commandFailed('adb emu kill', output);
  }

  private async waitUntilUnlisted(serial: DeviceId, deadline: number): Promise<void> {
    for (;;) {
      const output = await runAdb(this.config.runner, this.config, ['devices', '-l']);
      if (output.exitCode !== 0) throw commandFailed('adb devices -l', output);
      if (!parseAdbDevices(output.stdout).some((row) => row.serial === serial)) return;
      if (this.config.now() >= deadline) throw this.timeout(serial);
      await this.config.sleep(this.config.pollIntervalMs);
    }
  }

  private async waitUntilExited(owned: EmulatorProcess, serial: DeviceId, deadline: number): Promise<void> {
    const remaining = Math.max(0, deadline - this.config.now());
    const outcome = await Promise.race([
      owned.exited.then(() => 'exited' as const),
      this.config.sleep(remaining).then(() => 'timeout' as const),
    ]);
    if (outcome === 'timeout') throw this.timeout(serial);
  }

  private timeout(serial: DeviceId): DomainError {
    const seconds = String(Math.round(this.config.shutdownTimeoutMs / 1000));
    return new DomainError(
      'COMMAND_TIMEOUT',
      `${serial} did not shut down within ${seconds} s`,
      `shutdown was not confirmed within ${seconds} s; call device_status to check the device`,
    );
  }
}
