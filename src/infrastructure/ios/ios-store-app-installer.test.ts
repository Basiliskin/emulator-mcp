import { describe, expect, it } from 'vitest';
import type { StoreAppReference } from '../../domain/app/store-app-reference.js';
import { StoreAppReference as References } from '../../domain/app/store-app-reference.js';
import { DeviceId } from '../../domain/device/device-id.js';
import type { BootedDevice } from '../../domain/device/device.js';
import { DomainError } from '../../domain/shared/errors.js';
import { IosStoreAppInstaller, type PhoneStore, type StoreClock } from './ios-store-app-installer.js';

const UDID = '00008110-000C65C82132801E';
const phone: BootedDevice = {
  platform: 'ios',
  type: 'physical',
  name: undefined,
  displayName: 'Sergey Phone',
  address: DeviceId.parse(UDID),
  state: 'booted',
};
const reference: StoreAppReference = References.parse('https://apps.apple.com/us/app/plank/id6753717048');

// Probe section B, case A1 (before the tap).
const probeGetButton =
  '<XCUIElementTypeButton type="XCUIElementTypeButton" name="AppStore.offerButton[state=get]" label="Get" enabled="true" visible="true" accessible="true" x="132" y="171" width="74" height="32" index="5" traits="Button, UpdatesFrequently"/>';
// Probe section B, case D1 (after the install).
const probeOpenButton =
  '<XCUIElementTypeButton type="XCUIElementTypeButton" name="AppStore.offerButton[state=open]" label="Open" enabled="true" visible="true" accessible="true" x="132" y="171" width="74" height="32" index="5" traits="Button, UpdatesFrequently"/>';
const probeLoadingButton = probeGetButton.replace('state=get', 'state=loading').replace('label="Get"', 'label="Preparing to download"');
const hiddenStaleGet = probeGetButton.replace('visible="true"', 'visible="false"');
const page = (...elements: string[]): string => `<AppiumAUT><XCUIElementTypeApplication name="App Store">${elements.join('')}</XCUIElementTypeApplication></AppiumAUT>`;
const unavailableAlert = '<XCUIElementTypeAlert name="App Not Available" label="App Not Available"/>';
const unreachablePage = '<XCUIElementTypeStaticText value="Cannot Connect"/>';
// Constructed from the probe's Get button: the probe saw no price page (its section D6), so name and label are assumed.
const pricedButton = probeGetButton.replace('state=get', 'state=buy').replace('label="Get"', 'label="$1.99"');

const OPTIONS = { timeoutMs: 1000, pollIntervalMs: 100, pageSettleMs: 50 };
const BEFORE = ['com.google.Maps', 'net.whatsapp.WhatsApp'];
const NEW_ID = 'au.com.ocunecu.planker';

function fakeClock(): StoreClock & { sleeps: number[] } {
  let time = 0;
  const sleeps: number[] = [];
  return {
    sleeps,
    now: () => time,
    sleep: (ms) => {
      sleeps.push(ms);
      time += ms;
      return Promise.resolve();
    },
  };
}

interface Script {
  readonly sources: string[];
  readonly lists: string[][];
}

function fakePhone(script: Script, failure?: { on: keyof PhoneStore; error: Error }) {
  const log: string[] = [];
  const taps: [number, number][] = [];
  const opened: string[] = [];
  const sources = [...script.sources];
  const lists = [...script.lists];
  const guard = (name: keyof PhoneStore): void => {
    log.push(name);
    if (failure?.on === name) throw failure.error;
  };
  const fake: PhoneStore = {
    openUrl: (udid, url) => {
      guard('openUrl');
      opened.push(`${udid} ${url}`);
      return Promise.resolve();
    },
    pageSource: () => {
      guard('pageSource');
      return Promise.resolve(sources.length > 1 ? (sources.shift() as string) : (sources[0] ?? ''));
    },
    tap: (_udid, x, y) => {
      guard('tap');
      taps.push([x, y]);
      return Promise.resolve();
    },
    userAppIds: () => {
      guard('userAppIds');
      return Promise.resolve(lists.length > 1 ? (lists.shift() as string[]) : [...(lists[0] ?? [])]);
    },
  };
  return { fake, log, taps, opened };
}

const rejected = async (run: Promise<unknown>): Promise<DomainError> => {
  const error = await run.then(
    () => undefined,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(DomainError);
  return error as DomainError;
};

describe('IosStoreAppInstaller', () => {
  it('opens the probe page URL, taps the centre of the Get button the probe recorded and returns the one new bundle id', async () => {
    const { fake, taps, opened, log } = fakePhone({ sources: [page(probeGetButton)], lists: [BEFORE, BEFORE, [...BEFORE, NEW_ID]] });
    const installer = new IosStoreAppInstaller(fake, { ...OPTIONS, clock: fakeClock() });

    expect(await installer.install(phone, reference)).toBe(NEW_ID);
    expect(opened).toEqual([`${UDID} itms-apps://apps.apple.com/app/id6753717048`]);
    expect(taps).toEqual([[169, 187]]);
    expect(log.indexOf('tap')).toBeGreaterThan(log.indexOf('pageSource'));
    expect(log.indexOf('userAppIds')).toBeLessThan(log.indexOf('openUrl'));
  });

  it('taps the Redownload button of an app the Apple ID already owns', async () => {
    const redownload = probeGetButton.replace('state=get', 'state=redownload').replace('label="Get"', 'label="Redownload"');
    const { fake, taps } = fakePhone({ sources: [page(redownload)], lists: [BEFORE, BEFORE, [...BEFORE, NEW_ID]] });
    expect(await new IosStoreAppInstaller(fake, { ...OPTIONS, clock: fakeClock() }).install(phone, reference)).toBe(NEW_ID);
    expect(taps).toEqual([[169, 187]]);
  });

  it('does not tap a redownload state whose label is not exactly Redownload', async () => {
    const odd = probeGetButton.replace('state=get', 'state=redownload').replace('label="Get"', 'label="$1.99"');
    const { fake, taps } = fakePhone({ sources: [page(odd)], lists: [BEFORE] });
    expect((await rejected(new IosStoreAppInstaller(fake, { ...OPTIONS, clock: fakeClock() }).install(phone, reference))).code).toBe('APP_INSTALL_FAILED');
    expect(taps).toEqual([]);
  });

  it('waits the settle time after opening the page before reading it', async () => {
    const clock = fakeClock();
    const { fake } = fakePhone({ sources: [page(probeGetButton)], lists: [BEFORE, [...BEFORE, NEW_ID]] });
    await new IosStoreAppInstaller(fake, { ...OPTIONS, clock }).install(phone, reference);
    expect(clock.sleeps[0]).toBe(50);
  });

  it('keeps polling the app list at the interval until the app appears', async () => {
    const clock = fakeClock();
    const { fake } = fakePhone({ sources: [page(probeGetButton)], lists: [BEFORE, BEFORE, BEFORE, BEFORE, [...BEFORE, NEW_ID]] });
    expect(await new IosStoreAppInstaller(fake, { ...OPTIONS, clock }).install(phone, reference)).toBe(NEW_ID);
    expect(clock.sleeps).toEqual([50, 100, 100, 100]);
  });

  it('waits for the page to show the button when the first read has none', async () => {
    const { fake, taps } = fakePhone({ sources: [page(), page(probeGetButton)], lists: [BEFORE, [...BEFORE, NEW_ID]] });
    expect(await new IosStoreAppInstaller(fake, { ...OPTIONS, clock: fakeClock() }).install(phone, reference)).toBe(NEW_ID);
    expect(taps).toHaveLength(1);
  });

  it('does not tap a stale Get button that is hidden under an alert and fails as unavailable', async () => {
    const { fake, taps } = fakePhone({ sources: [page(hiddenStaleGet, unavailableAlert)], lists: [BEFORE] });
    const error = await rejected(new IosStoreAppInstaller(fake, { ...OPTIONS, clock: fakeClock() }).install(phone, reference));
    expect(error.code).toBe('APP_INSTALL_FAILED');
    expect(error.message).toContain('not available');
    expect(taps).toEqual([]);
  });

  it('fails as unavailable on the page that could not be loaded, with zero taps', async () => {
    const { fake, taps } = fakePhone({ sources: [page(unreachablePage)], lists: [BEFORE] });
    const error = await rejected(new IosStoreAppInstaller(fake, { ...OPTIONS, clock: fakeClock() }).install(phone, reference));
    expect(error.code).toBe('APP_INSTALL_FAILED');
    expect(taps).toEqual([]);
  });

  it('refuses a priced page with APP_INSTALL_FAILED before any tap', async () => {
    const { fake, taps, log } = fakePhone({ sources: [page(pricedButton)], lists: [BEFORE] });
    const error = await rejected(new IosStoreAppInstaller(fake, { ...OPTIONS, clock: fakeClock() }).install(phone, reference));
    expect(error.code).toBe('APP_INSTALL_FAILED');
    expect(error.message).toContain('$1.99');
    expect(taps).toEqual([]);
    expect(log).not.toContain('tap');
  });

  it('does not tap a button whose state is get but whose label is not exactly Get', async () => {
    const nearMiss = probeGetButton.replace('label="Get"', 'label="Get Started"');
    const { fake, taps } = fakePhone({ sources: [page(nearMiss)], lists: [BEFORE] });
    const error = await rejected(new IosStoreAppInstaller(fake, { ...OPTIONS, clock: fakeClock() }).install(phone, reference));
    expect(error.code).toBe('APP_INSTALL_FAILED');
    expect(taps).toEqual([]);
  });

  it('does not tap a button whose name only contains the get state', async () => {
    const nearMiss = probeGetButton.replace('AppStore.offerButton[state=get]', 'AppStore.offerButton[state=get-again]');
    const { fake, taps } = fakePhone({ sources: [page(nearMiss)], lists: [BEFORE] });
    expect((await rejected(new IosStoreAppInstaller(fake, { ...OPTIONS, clock: fakeClock() }).install(phone, reference))).code).toBe('APP_INSTALL_FAILED');
    expect(taps).toEqual([]);
  });

  it('does not tap a disabled Get button', async () => {
    const { fake, taps } = fakePhone({ sources: [page(probeGetButton.replace('enabled="true"', 'enabled="false"'))], lists: [BEFORE] });
    expect((await rejected(new IosStoreAppInstaller(fake, { ...OPTIONS, clock: fakeClock() }).install(phone, reference))).code).toBe('APP_INSTALL_FAILED');
    expect(taps).toEqual([]);
  });

  it('does not tap when two offer buttons are visible', async () => {
    const { fake, taps } = fakePhone({ sources: [page(probeGetButton, probeGetButton)], lists: [BEFORE] });
    expect((await rejected(new IosStoreAppInstaller(fake, { ...OPTIONS, clock: fakeClock() }).install(phone, reference))).code).toBe('APP_INSTALL_FAILED');
    expect(taps).toEqual([]);
  });

  it('refuses an Open page as already installed with zero taps', async () => {
    const { fake, taps } = fakePhone({ sources: [page(probeOpenButton)], lists: [BEFORE] });
    const error = await rejected(new IosStoreAppInstaller(fake, { ...OPTIONS, clock: fakeClock() }).install(phone, reference));
    expect(error.code).toBe('APP_INSTALL_FAILED');
    expect(error.message).toContain('already shows Open');
    expect(taps).toEqual([]);
  });

  it('fails with APP_INSTALL_FAILED and no tap when no offer button shows before the timeout', async () => {
    const clock = fakeClock();
    const { fake, taps } = fakePhone({ sources: [page()], lists: [BEFORE] });
    const error = await rejected(new IosStoreAppInstaller(fake, { ...OPTIONS, clock }).install(phone, reference));
    expect(error.code).toBe('APP_INSTALL_FAILED');
    expect(error.message).toContain('no Get button');
    expect(taps).toEqual([]);
    expect(clock.now()).toBeGreaterThanOrEqual(OPTIONS.timeoutMs);
  });

  it('on a page already downloading, does not tap and waits for the new app', async () => {
    const { fake, taps } = fakePhone({ sources: [page(probeLoadingButton)], lists: [BEFORE, [...BEFORE, NEW_ID]] });
    expect(await new IosStoreAppInstaller(fake, { ...OPTIONS, clock: fakeClock() }).install(phone, reference)).toBe(NEW_ID);
    expect(taps).toEqual([]);
  });

  it('fails with COMMAND_TIMEOUT telling the person to confirm on the phone when no app appears', async () => {
    const clock = fakeClock();
    const { fake, taps } = fakePhone({ sources: [page(probeGetButton)], lists: [BEFORE] });
    const error = await rejected(new IosStoreAppInstaller(fake, { ...OPTIONS, clock }).install(phone, reference));
    expect(error.code).toBe('COMMAND_TIMEOUT');
    expect(error.hint).toContain('Confirm the download on the phone');
    expect(taps).toHaveLength(1);
    expect(clock.now()).toBeGreaterThanOrEqual(OPTIONS.timeoutMs);
  });

  it('returns no id when several apps appear, and says so', async () => {
    const { fake } = fakePhone({ sources: [page(probeGetButton)], lists: [BEFORE, [...BEFORE, NEW_ID, 'com.example.other']] });
    const error = await rejected(new IosStoreAppInstaller(fake, { ...OPTIONS, clock: fakeClock() }).install(phone, reference));
    expect(error.code).toBe('APP_INSTALL_FAILED');
    expect(error.message).toContain(NEW_ID);
    expect(error.message).toContain('com.example.other');
  });

  it('fails when the new app has an id this server cannot represent', async () => {
    const { fake } = fakePhone({ sources: [page(probeGetButton)], lists: [BEFORE, [...BEFORE, 'il.co.mizrahi-tefahot.app']] });
    const error = await rejected(new IosStoreAppInstaller(fake, { ...OPTIONS, clock: fakeClock() }).install(phone, reference));
    expect(error.code).toBe('APP_INSTALL_FAILED');
    expect(error.message).toContain('il.co.mizrahi-tefahot.app');
  });

  it.each(['userAppIds', 'openUrl', 'pageSource', 'tap'] as const)('lets APPIUM_UNAVAILABLE from %s through unchanged', async (on) => {
    const unavailable = new DomainError('APPIUM_UNAVAILABLE', 'Appium did not answer', 'Start Appium');
    const { fake } = fakePhone({ sources: [page(probeGetButton)], lists: [BEFORE] }, { on, error: unavailable });
    const error = await rejected(new IosStoreAppInstaller(fake, { ...OPTIONS, clock: fakeClock() }).install(phone, reference));
    expect(error).toBe(unavailable);
  });

  it('lets APPIUM_UNAVAILABLE from the app list while polling through unchanged', async () => {
    const unavailable = new DomainError('APPIUM_UNAVAILABLE', 'Appium did not answer', 'Start Appium');
    let reads = 0;
    const { fake } = fakePhone({ sources: [page(probeGetButton)], lists: [BEFORE] });
    const flaky: PhoneStore = {
      ...fake,
      userAppIds: () => (++reads === 1 ? Promise.resolve(BEFORE) : Promise.reject(unavailable)),
    };
    expect(await rejected(new IosStoreAppInstaller(flaky, { ...OPTIONS, clock: fakeClock() }).install(phone, reference))).toBe(unavailable);
  });

  it('exposes no way to type text or change settings', () => {
    const { fake } = fakePhone({ sources: [], lists: [] });
    expect(Object.keys(fake).sort()).toEqual(['openUrl', 'pageSource', 'tap', 'userAppIds']);
  });
});
