import type { AppId } from '../domain/app/app-id.js';
import type { StoreAppInstaller } from '../domain/app/store-app-installer.js';
import { StoreAppReference } from '../domain/app/store-app-reference.js';
import type { DeviceCatalog } from '../domain/device/device-catalog.js';
import { isPhysical } from '../domain/device/device.js';
import { DomainError } from '../domain/shared/errors.js';
import { nameOrAddress } from './device-dto.js';
import { lookUpBootedDevice } from './device-lookup.js';

export class InstallAppFromStore {
  constructor(
    private readonly catalogs: readonly DeviceCatalog[],
    private readonly installer: StoreAppInstaller,
  ) {}

  async execute(input: { readonly device: string; readonly app: string }): Promise<{ app: { id: AppId } }> {
    const device = await lookUpBootedDevice(this.catalogs, input.device);
    if (device.platform !== 'ios' || !isPhysical(device)) {
      throw new DomainError(
        'INVALID_ARGUMENT',
        `app_install_from_store works only on a physical iPhone, not on ${nameOrAddress(device)}`,
        'Use app_install with the path of an .apk file for an Android device.',
      );
    }
    const reference = StoreAppReference.parse(input.app);
    const id = await this.installer.install(device, reference);
    return { app: { id } };
  }
}
