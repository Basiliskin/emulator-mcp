import { AppId } from '../../domain/app/app-id.js';
import type { StoreAppInstaller } from '../../domain/app/store-app-installer.js';
import type { StoreAppReference } from '../../domain/app/store-app-reference.js';
import type { BootedDevice } from '../../domain/device/device.js';
import { DomainError } from '../../domain/shared/errors.js';

export interface PhoneStore {
  openUrl(udid: string, url: string): Promise<void>;
  pageSource(udid: string): Promise<string>;
  tap(udid: string, x: number, y: number): Promise<void>;
  userAppIds(udid: string): Promise<string[]>;
}

export interface StoreClock {
  now(): number;
  sleep(ms: number): Promise<void>;
}

export interface StoreInstallOptions {
  readonly timeoutMs: number;
  readonly pollIntervalMs: number;
  readonly pageSettleMs: number;
  readonly clock?: StoreClock;
}

const systemClock: StoreClock = {
  now: () => Date.now(),
  sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
};

const OFFER_BUTTON_NAME = /^AppStore\.offerButton\[state=([^\]]*)\]$/;
const UNAVAILABLE_ALERT = 'App Not Available';
const UNREACHABLE_PAGE = 'Cannot Connect';

type Offer =
  | { kind: 'get'; x: number; y: number }
  | { kind: 'open' }
  | { kind: 'loading' }
  | { kind: 'other'; state: string; label: string }
  | { kind: 'not-yet' }
  | { kind: 'unavailable' };

function attributes(tag: string): Map<string, string> {
  return new Map([...tag.matchAll(/\s([A-Za-z][\w-]*)="([^"]*)"/g)].map((match) => [match[1] ?? '', match[2] ?? '']));
}

function classify(source: string): Offer {
  const buttons = [...source.matchAll(/<XCUIElementTypeButton\b[^>]*>/g)]
    .map((match) => attributes(match[0]))
    .filter((attrs) => attrs.get('visible') === 'true' && OFFER_BUTTON_NAME.test(attrs.get('name') ?? ''));
  const [button] = buttons;
  if (buttons.length === 1 && button !== undefined) {
    const state = OFFER_BUTTON_NAME.exec(button.get('name') ?? '')?.[1] ?? '';
    const label = button.get('label') ?? '';
    const tappable = (state === 'get' && label === 'Get') || (state === 'redownload' && label === 'Redownload');
    if (tappable && button.get('enabled') === 'true') {
      const [x, y, width, height] = ['x', 'y', 'width', 'height'].map((key) => Number(button.get(key)));
      if ([x, y, width, height].every((value) => Number.isFinite(value) && value !== undefined)) {
        return { kind: 'get', x: (x as number) + (width as number) / 2, y: (y as number) + (height as number) / 2 };
      }
    }
    if (state === 'open' && label === 'Open') return { kind: 'open' };
    if (state === 'loading') return { kind: 'loading' };
    return { kind: 'other', state, label };
  }
  if (buttons.length > 1) return { kind: 'other', state: 'several', label: '' };
  if (source.includes(UNAVAILABLE_ALERT) || source.includes(UNREACHABLE_PAGE)) return { kind: 'unavailable' };
  return { kind: 'not-yet' };
}

const refusal = (message: string, hint: string): DomainError => new DomainError('APP_INSTALL_FAILED', message, hint);

export class IosStoreAppInstaller implements StoreAppInstaller {
  private readonly clock: StoreClock;

  constructor(
    private readonly phone: PhoneStore,
    private readonly options: StoreInstallOptions,
  ) {
    this.clock = options.clock ?? systemClock;
  }

  async install(device: BootedDevice, reference: StoreAppReference): Promise<AppId> {
    const udid = device.address;
    const deadline = this.clock.now() + this.options.timeoutMs;
    const before = new Set(await this.phone.userAppIds(udid));
    await this.phone.openUrl(udid, reference.pageUrl);
    await this.clock.sleep(this.options.pageSettleMs);

    const offer = await this.waitForOffer(udid, deadline);
    if (offer.kind === 'get') await this.phone.tap(udid, offer.x, offer.y);
    return this.waitForNewApp(udid, before, deadline);
  }

  private async waitForOffer(udid: string, deadline: number): Promise<Offer> {
    for (;;) {
      const offer = classify(await this.phone.pageSource(udid));
      switch (offer.kind) {
        case 'get':
        case 'loading':
          return offer;
        case 'open':
          throw refusal(
            'The app already shows Open on the App Store page, so it is installed and its id cannot be read from the page',
            'Use app_info or app_launch with its bundle id; nothing was tapped.',
          );
        case 'other':
          throw refusal(
            `The App Store page shows "${offer.label}" (state ${offer.state}) instead of Get, so the app may be paid or not available; nothing was tapped`,
            'Only free apps can be installed this way. Install it on the phone by hand.',
          );
        case 'unavailable':
          throw refusal(
            'The App Store says the app is not available or its page could not be loaded; nothing was tapped',
            'Check the App Store id or link, and that the phone is online and the app is available in its country.',
          );
        case 'not-yet':
          if (this.clock.now() >= deadline) {
            throw refusal(
              'The App Store page showed no Get button before the time ran out; nothing was tapped',
              'Look at the phone, unlock it, and try again.',
            );
          }
          await this.clock.sleep(this.options.pollIntervalMs);
      }
    }
  }

  private async waitForNewApp(udid: string, before: ReadonlySet<string>, deadline: number): Promise<AppId> {
    for (;;) {
      const added = (await this.phone.userAppIds(udid)).filter((id) => !before.has(id));
      const [only] = added;
      if (added.length > 1) {
        throw refusal(
          `Several apps appeared on the iPhone (${added.join(', ')}), so the installed one cannot be told apart`,
          'Check with app_info which one is the app you wanted.',
        );
      }
      if (only !== undefined) return this.asAppId(only);
      if (this.clock.now() >= deadline) {
        throw new DomainError(
          'COMMAND_TIMEOUT',
          'The app did not appear on the iPhone in time. The phone probably asks to confirm the download',
          'Confirm the download on the phone (it may ask for the Apple ID password), then check with app_info or call this tool again.',
        );
      }
      await this.clock.sleep(this.options.pollIntervalMs);
    }
  }

  private asAppId(bundleId: string): AppId {
    try {
      return AppId.parse(bundleId);
    } catch {
      throw refusal(`The app was installed as ${bundleId}, an id this server cannot represent`, 'Use that id by hand on the phone.');
    }
  }
}
