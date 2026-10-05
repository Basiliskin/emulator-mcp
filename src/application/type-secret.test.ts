import { describe, expect, it } from 'vitest';
import type { DeviceCatalog } from '../domain/device/device-catalog.js';
import { DeviceId } from '../domain/device/device-id.js';
import type { Device } from '../domain/device/device.js';
import type { TextTyper } from '../domain/input/text-typer.js';
import type { SecretStore } from '../domain/secret/secret-store.js';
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
  return { typed, useCase: new TypeSecret([catalog], reader, foreground, store, typer) };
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
});
