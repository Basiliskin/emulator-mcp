import type { AppId } from '../../domain/app/app-id.js';
import type { AppInspector } from '../../domain/app/app-inspector.js';
import type { DeviceId } from '../../domain/device/device-id.js';
import { DomainError } from '../../domain/shared/errors.js';
import type { CommandOutput, CommandRunner } from '../command/command-runner.js';
import { commandFailed, runAdb } from './android-device-catalog.js';
import { parsePmPath } from './pm-path-parser.js';

export interface AndroidAppInspectorConfig {
  readonly runner: CommandRunner;
  readonly adbPath: string;
  readonly commandTimeoutMs: number;
}

// adb already lists the emulator as `device` before Android's package service is up; pm path then
// fails exactly like this (pm-path.mid-boot.* fixtures).
const PACKAGE_SERVICE_MISSING = { exitCode: 20, stderr: "cmd: Can't find service: package" };

const isMidBoot = (output: CommandOutput): boolean =>
  output.exitCode === PACKAGE_SERVICE_MISSING.exitCode &&
  output.stdout.trim() === '' &&
  output.stderr.trim() === PACKAGE_SERVICE_MISSING.stderr;

export class AndroidAppInspector implements AppInspector {
  constructor(private readonly config: AndroidAppInspectorConfig) {}

  async isInstalled(serial: DeviceId, app: AppId): Promise<boolean> {
    const output = await runAdb(this.config.runner, this.config, ['-s', serial, 'shell', 'pm', 'path', app]);
    const result = parsePmPath(output);
    if (result === 'installed') return true;
    if (result === 'not-installed') return false;
    if (isMidBoot(output)) {
      throw new DomainError(
        'DEVICE_NOT_BOOTED',
        `Device ${serial} has not finished booting`,
        'call device_boot and wait for it to return',
      );
    }
    throw commandFailed('adb shell pm path', output);
  }
}
