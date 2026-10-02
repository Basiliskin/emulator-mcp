import type { AppInstaller } from '../../domain/app/app-installer.js';
import type { AppPackageFile } from '../../domain/app/app-package-file.js';
import type { BootedDevice } from '../../domain/device/device.js';
import { DomainError } from '../../domain/shared/errors.js';
import { NOT_READY_HINT, type Adb } from './adb.js';
import { parseAdbInstall } from './adb-install-parser.js';

export interface AndroidAppInstallerConfig {
  readonly installTimeoutMs: number;
}

export class AndroidAppInstaller implements AppInstaller {
  constructor(
    private readonly adb: Adb,
    private readonly config: AndroidAppInstallerConfig,
  ) {}

  async install(device: BootedDevice, file: AppPackageFile): Promise<void> {
    const output = await this.adb.install(device.address, file, this.config.installTimeoutMs);
    const result = parseAdbInstall(output);
    switch (result.kind) {
      case 'installed':
        return;
      case 'rejected':
        throw new DomainError(
          'APP_INSTALL_FAILED',
          `The device rejected ${file}: ${result.reason}`,
          "Check that the file is a valid .apk built for this device; the capitalised INSTALL_... word in the message is Android's own install failure code.",
        );
      case 'missing-file':
        throw new DomainError(
          'INVALID_ARGUMENT',
          `App package file not found: ${file}`,
          'Pass the absolute path of an existing .apk file on the machine running this server.',
        );
      case 'not-booted':
        throw new DomainError(
          'DEVICE_NOT_BOOTED',
          `Device ${device.address} has not finished booting`,
          NOT_READY_HINT,
        );
      case 'error':
        throw this.adb.commandFailed('adb install', output);
    }
  }
}
