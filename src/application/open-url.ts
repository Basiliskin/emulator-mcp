import type { DeviceCatalog } from '../domain/device/device-catalog.js';
import { Url } from '../domain/url/url.js';
import type { UrlOpener } from '../domain/url/url-opener.js';
import { lookUpBootedDevice } from './device-lookup.js';

export class OpenUrl {
  constructor(
    private readonly catalogs: readonly DeviceCatalog[],
    private readonly opener: UrlOpener,
  ) {}

  async execute(input: { readonly device: string; readonly url: string }): Promise<{ url: string }> {
    const device = await lookUpBootedDevice(this.catalogs, input.device);
    const url = Url.parse(input.url);
    await this.opener.open(device, url);
    return { url };
  }
}
