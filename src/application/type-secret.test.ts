import { describe, expect, it } from 'vitest';
import type { DeviceCatalog } from '../domain/device/device-catalog.js';
import { DeviceId } from '../domain/device/device-id.js';
import type { Device } from '../domain/device/device.js';
import type { TextTyper } from '../domain/input/text-typer.js';
import type { SecretStore } from '../domain/secret/secret-store.js';
import { TotpSeed } from '../domain/secret/totp-seed.js';
import type { ForegroundApp, ForegroundAppReader } from '../domain/screen/foreground-app-reader.js';
import { DomainError } from '../domain/shared/errors.js';
import type { UiElement, UiTree } from '../domain/ui/ui-tree.js';
import type { UiTreeReader } from '../domain/ui/ui-tree-reader.js';
import { TypeSecret } from './type-secret.js';

const SERIAL = 'emulator-5554';
const APP = 'com.example.app';
const VALUE = 'hunter2-Zq9!';
const bounds = { left: 0, top: 0, right: 10, bottom: 10 };

const booted: Device = { platform: 'android', type: 'emulator', name: DeviceId.parse('Pixel_9'), address: DeviceId.parse(SERIAL), state: 'booted' };
const catalog: DeviceCatalog = { listDevices: () => Promise.resolve([booted]) };

const element = (extra: Partial<UiElement> = {}): UiElement => ({ bounds, text: '', type: 'android.widget.EditText', id: '', focused: true, ...extra });
const treeOf = (...elements: UiElement[]): UiTree => ({ screenSize: { width: 10, height: 10 }, elements });

interface Setup {
  readonly value?: string | undefined;
  readonly foreground?: ForegroundApp;
  readonly tree?: UiTree;
  readonly typerError?: Error;
  readonly nowMs?: number;
}

function build(setup: Setup = {}) {
  const typed: string[] = [];
  const store: SecretStore = { read: () => ('value' in setup ? setup.value : VALUE) };
  const reader: UiTreeReader = { read: () => Promise.resolve(setup.tree ?? treeOf(element())) };
  const foreground: ForegroundAppReader = { read: () => Promise.resolve('foreground' in setup ? (setup.foreground ?? null) : { package: APP, activity: 'Main' }) };
  const typer: TextTyper = {
    type: (_device, text) => {
      typed.push(text);
      return setup.typerError ? Promise.reject(setup.typerError) : Promise.resolve();
    },
  };
  const sleeps: number[] = [];
  let clock = setup.nowMs ?? 0;
  const sleep = (ms: number): Promise<void> => {
    sleeps.push(ms);
    clock += ms;
    return Promise.resolve();
  };
  return { typed, sleeps, useCase: new TypeSecret([catalog], reader, foreground, store, typer, sleep, () => clock) };
}

const run = (setup: Setup = {}, kind = 'password') => {
  const { typed, useCase } = build(setup);
  return { typed, promise: useCase.execute({ device: SERIAL, appId: APP, kind }) };
};

async function refusal(setup: Setup, kind = 'password'): Promise<DomainError> {
  const { typed, promise } = run(setup, kind);
  const error = await promise.then(() => undefined, (e: unknown) => e);
  expect(error).toBeInstanceOf(DomainError);
  expect(typed).toEqual([]);
  expect(JSON.stringify(error)).not.toContain(VALUE);
  expect((error as DomainError).message).not.toContain(VALUE);
  expect((error as DomainError).hint ?? '').not.toContain(VALUE);
  return error as DomainError;
}

describe('TypeSecret', () => {
  it('types the Secret into the single focused editable field and returns only ok and length', async () => {
    const { typed, promise } = run();
    const result = await promise;
    expect(result).toStrictEqual({ ok: true, length: VALUE.length });
    expect(typed).toEqual([VALUE]);
    expect(JSON.stringify(result)).not.toContain(VALUE);
  });

  it('accepts a focused password field whose class is not an EditText', async () => {
    const { promise } = run({ tree: treeOf(element({ type: 'android.view.View', password: true })) });
    await expect(promise).resolves.toMatchObject({ ok: true });
  });

  it('refuses when the named app is not in the foreground', async () => {
    const error = await refusal({ foreground: { package: 'com.android.launcher', activity: 'Home' } });
    expect(error.code).toBe('WRONG_FOREGROUND_APP');
  });

  it('refuses when no app is in the foreground', async () => {
    expect((await refusal({ foreground: null })).code).toBe('WRONG_FOREGROUND_APP');
  });

  it('refuses a missing variable naming only the variable', async () => {
    const error = await refusal({ value: undefined });
    expect(error.code).toBe('SECRET_NOT_SET');
    expect(error.message).toContain('APP_PASS_COM_EXAMPLE_APP');
  });

  it('refuses a value that breaks the ui_type rule without echoing it', async () => {
    const bad = "it's-a-Secret-with-quote";
    const { typed, promise } = run({ value: bad });
    const error = await promise.then(() => undefined, (e: unknown) => e);
    expect((error as DomainError).code).toBe('INVALID_ARGUMENT');
    expect(JSON.stringify(error)).not.toContain(bad);
    expect(typed).toEqual([]);
  });

  it('refuses when nothing is focused', async () => {
    expect((await refusal({ tree: treeOf(element({ focused: false })) })).code).toBe('FIELD_NOT_READY');
  });

  it('refuses when two elements are focused', async () => {
    expect((await refusal({ tree: treeOf(element(), element()) })).code).toBe('FIELD_NOT_READY');
  });

  it('refuses a focused element that is not editable', async () => {
    expect((await refusal({ tree: treeOf(element({ type: 'android.widget.Button' })) })).code).toBe('FIELD_NOT_READY');
  });

  it('hides adb output that echoes the typed text when typing fails', async () => {
    const error = await (async () => {
      const { promise } = run({ typerError: new DomainError('COMMAND_FAILED', `adb: error typing ${VALUE}`) });
      return promise.then(() => undefined, (e: unknown) => e);
    })();
    expect((error as DomainError).code).toBe('COMMAND_FAILED');
    expect((error as DomainError).message).not.toContain(VALUE);
    expect(JSON.stringify(error)).not.toContain(VALUE);
  });

  it('refuses an unknown kind and an app id with an underscore', async () => {
    expect((await refusal({}, 'token')).code).toBe('INVALID_ARGUMENT');
    const { useCase } = build();
    await expect(useCase.execute({ device: SERIAL, appId: 'com.my_app', kind: 'user' })).rejects.toMatchObject({ code: 'INVALID_ARGUMENT' });
  });

  describe('on a Physical iPhone', () => {
    const UDID = '00008110-000C65C82132801E';
    const phone: Device = { platform: 'ios', type: 'physical', name: undefined, displayName: 'Sergey Phone', address: DeviceId.parse(UDID), state: 'booted' };
    const iosCatalog: DeviceCatalog = { listDevices: () => Promise.resolve([phone]) };
    const field = (extra: Partial<UiElement> = {}): UiElement => element({ type: 'XCUIElementTypeTextField', password: false, ...extra });
    const secure = (extra: Partial<UiElement> = {}): UiElement => field({ type: 'XCUIElementTypeSecureTextField', password: true, ...extra });
    const loginForm = treeOf(field(), secure());
    const IPHONE_APP = 'com.google.chrome.ios';

    const iphone = (setup: Setup = {}, kind = 'password') => {
      const typed: string[] = [];
      const store: SecretStore = { read: () => ('value' in setup ? setup.value : VALUE) };
      const reader: UiTreeReader = { read: () => Promise.resolve(setup.tree ?? loginForm) };
      const foreground: ForegroundAppReader = {
        read: () => Promise.resolve('foreground' in setup ? (setup.foreground ?? null) : { package: IPHONE_APP, activity: '' }),
      };
      const typer: TextTyper = {
        type: (_device, text) => {
          typed.push(text);
          return setup.typerError ? Promise.reject(setup.typerError) : Promise.resolve();
        },
      };
      const useCase = new TypeSecret([catalog, iosCatalog], reader, foreground, store, typer, () => Promise.resolve(), () => 0);
      return { typed, promise: useCase.execute({ device: UDID, appId: IPHONE_APP, kind }) };
    };

    const iphoneRefusal = async (setup: Setup, kind = 'password'): Promise<DomainError> => {
      const { typed, promise } = iphone(setup, kind);
      const error = await promise.then(() => undefined, (e: unknown) => e);
      expect(error).toBeInstanceOf(DomainError);
      expect(typed).toEqual([]);
      expect(JSON.stringify(error)).not.toContain(VALUE);
      return error as DomainError;
    };

    it('types a password into the secure field of a two-field login form and returns only ok and length', async () => {
      const { typed, promise } = iphone();
      const result = await promise;
      expect(result).toStrictEqual({ ok: true, length: VALUE.length });
      expect(typed).toEqual([VALUE]);
    });

    it('types a user name into the text field of a two-field login form (probe R17, R25)', async () => {
      const { typed, promise } = iphone({}, 'user');
      await expect(promise).resolves.toMatchObject({ ok: true });
      expect(typed).toEqual([VALUE]);
    });

    it('accepts a single focused search field for a user name (probe R22)', async () => {
      const { promise } = iphone({ tree: treeOf(field({ type: 'XCUIElementTypeSearchField' })) }, 'user');
      await expect(promise).resolves.toMatchObject({ ok: true });
    });

    it('refuses a focused element that is not a field (probe Decisions 2)', async () => {
      const tree = treeOf(field({ type: 'XCUIElementTypeButton' }));
      expect((await iphoneRefusal({ tree })).code).toBe('FIELD_NOT_READY');
      expect((await iphoneRefusal({ tree }, 'user')).code).toBe('FIELD_NOT_READY');
    });

    it('refuses with no keyboard up, so nothing is focused (probe R14, R15)', async () => {
      const tree = treeOf(field({ focused: false }), secure({ focused: false }));
      expect((await iphoneRefusal({ tree })).code).toBe('FIELD_NOT_READY');
    });

    it('refuses a password when the form has no secure field, and a user name when it has two text fields', async () => {
      expect((await iphoneRefusal({ tree: treeOf(field()) })).code).toBe('FIELD_NOT_READY');
      expect((await iphoneRefusal({ tree: treeOf(field(), field()) }, 'user')).code).toBe('FIELD_NOT_READY');
    });

    it('refuses a user name when only a secure field is focused', async () => {
      expect((await iphoneRefusal({ tree: treeOf(secure()) }, 'user')).code).toBe('FIELD_NOT_READY');
    });

    it('refuses when a different app is in front', async () => {
      expect((await iphoneRefusal({ foreground: { package: 'com.apple.springboard', activity: '' } })).code).toBe('WRONG_FOREGROUND_APP');
      expect((await iphoneRefusal({ foreground: null })).code).toBe('WRONG_FOREGROUND_APP');
    });

    it('refuses a missing variable naming only the variable', async () => {
      const error = await iphoneRefusal({ value: undefined });
      expect(error.code).toBe('SECRET_NOT_SET');
      expect(error.message).toContain('APP_PASS_COM_GOOGLE_CHROME_IOS');
    });

    it('refuses a value that breaks the ui_type rule without echoing it', async () => {
      const bad = "it's-a-Secret-with-quote";
      const error = await iphoneRefusal({ value: bad });
      expect(error.code).toBe('INVALID_ARGUMENT');
      expect(JSON.stringify(error)).not.toContain(bad);
    });

    it('refuses an invalid TOTP seed without echoing it', async () => {
      const bad = 'not-a-seed-1089';
      const error = await iphoneRefusal({ value: bad }, 'totp');
      expect(error.code).toBe('INVALID_ARGUMENT');
      expect(JSON.stringify(error)).not.toContain(bad);
    });

    it('hides typer output that echoes the typed text when typing fails', async () => {
      const { promise } = iphone({ typerError: new DomainError('COMMAND_FAILED', `appium: error typing ${VALUE}`, `hint ${VALUE}`) });
      const error = await promise.then(() => undefined, (e: unknown) => e);
      expect((error as DomainError).code).toBe('COMMAND_FAILED');
      expect(JSON.stringify(error)).not.toContain(VALUE);
    });
  });

  describe('totp kind', () => {
    const SEED_TEXT = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';
    const SEED = TotpSeed.parse(SEED_TEXT);
    const STEP_START = 1_111_111_080_000;

    const totp = (setup: Setup = {}) => {
      const { typed, sleeps, useCase } = build({ value: SEED_TEXT, ...setup });
      const promise = useCase.execute({ device: SERIAL, appId: APP, kind: 'totp' });
      return { typed, sleeps, promise };
    };

    it('types the code for the current time without waiting and returns only ok and length', async () => {
      const nowMs = STEP_START + 10_000;
      const { typed, sleeps, promise } = totp({ nowMs });
      const result = await promise;
      expect(typed).toEqual([TotpSeed.codeAt(SEED, nowMs)]);
      expect(sleeps).toEqual([]);
      expect(JSON.stringify(result)).toBe('{"ok":true,"length":6}');
      expect(JSON.stringify(result)).not.toContain(typed[0]!);
    });

    it('waits for the next step when under 3 seconds remain and types that step\'s code', async () => {
      const nowMs = STEP_START + 28_000;
      const { typed, sleeps, promise } = totp({ nowMs });
      await promise;
      expect(sleeps).toEqual([2050]);
      expect(typed).toEqual([TotpSeed.codeAt(SEED, STEP_START + 30_050)]);
      expect(typed[0]).not.toBe(TotpSeed.codeAt(SEED, nowMs));
    });

    it('does not wait when exactly 3 seconds remain', async () => {
      const { sleeps, promise } = totp({ nowMs: STEP_START + 27_000 });
      await promise;
      expect(sleeps).toEqual([]);
    });

    it('refuses a missing variable naming APP_TOTP_ only', async () => {
      const { typed, promise } = totp({ value: undefined });
      const error = await promise.then(() => undefined, (e: unknown) => e);
      expect((error as DomainError).code).toBe('SECRET_NOT_SET');
      expect((error as DomainError).message).toContain('APP_TOTP_COM_EXAMPLE_APP');
      expect(typed).toEqual([]);
    });

    it('refuses an invalid seed without typing, waiting or echoing it', async () => {
      const bad = 'not-a-seed-1089';
      const { typed, sleeps, promise } = totp({ value: bad, nowMs: STEP_START + 29_000 });
      const error = await promise.then(() => undefined, (e: unknown) => e);
      expect((error as DomainError).code).toBe('INVALID_ARGUMENT');
      expect((error as DomainError).message).toContain('APP_TOTP_COM_EXAMPLE_APP');
      expect(JSON.stringify(error)).not.toContain(bad);
      expect(typed).toEqual([]);
      expect(sleeps).toEqual([]);
    });

    it.each([
      ['wrong foreground app', { foreground: { package: 'com.android.launcher', activity: 'Home' } }, 'WRONG_FOREGROUND_APP'],
      ['no focused field', { tree: treeOf(element({ focused: false })) }, 'FIELD_NOT_READY'],
    ] as const)('types nothing and does not wait on %s', async (_name, setup, code) => {
      const { typed, sleeps, promise } = totp({ ...setup, nowMs: STEP_START + 29_000 });
      await expect(promise).rejects.toMatchObject({ code });
      expect(typed).toEqual([]);
      expect(sleeps).toEqual([]);
    });

    it('never puts the seed or the code in a typing failure', async () => {
      const { promise } = totp({ nowMs: STEP_START, typerError: new DomainError('COMMAND_FAILED', `adb: ${SEED_TEXT}`) });
      const error = await promise.then(() => undefined, (e: unknown) => e);
      expect((error as DomainError).code).toBe('COMMAND_FAILED');
      expect(JSON.stringify(error)).not.toContain(SEED_TEXT);
      expect(JSON.stringify(error)).not.toContain(TotpSeed.codeAt(SEED, STEP_START));
    });
  });
});
