import { describe, expect, it } from 'vitest';
import { OpenUrl } from '../../application/open-url.js';
import type { DeviceCatalog } from '../../domain/device/device-catalog.js';
import { DeviceId } from '../../domain/device/device-id.js';
import type { DomainError } from '../../domain/shared/errors.js';
import { Adb } from '../../infrastructure/android/adb.js';
import { AndroidUrlOpener } from '../../infrastructure/android/android-url-opener.js';
import { FakeCommandRunner } from '../../infrastructure/command/fake-command-runner.js';
import { URL_RULE } from '../../domain/url/url.js';
import { urlTools } from './url-tools.js';

const ADB = '/opt/sdk/platform-tools/adb';
const catalog: DeviceCatalog = {
  listDevices: () =>
    Promise.resolve([
      { platform: 'android', type: 'emulator', name: DeviceId.parse('Pixel_9'), address: DeviceId.parse('emulator-5554'), state: 'booted' },
    ]),
};
const view = (argument: string) => ['-s', 'emulator-5554', 'shell', 'am', 'start', '-a', 'android.intent.action.VIEW', '-d', argument];

function setup() {
  const runner = new FakeCommandRunner();
  const adb = new Adb(runner, { adbPath: ADB, commandTimeoutMs: 5_000 });
  const [definition] = urlTools({ openUrl: new OpenUrl([catalog], new AndroidUrlOpener(adb)) });
  if (!definition) throw new Error('no open_url definition');
  return { runner, definition };
}

describe('open_url', () => {
  it('echoes the URL and makes exactly one adb shell call on success', async () => {
    const { runner, definition } = setup();
    runner.respondWith(ADB, view("'https://example.com/a?b=1#c'"), { exitCode: 0, stdout: 'Starting: Intent { act=android.intent.action.VIEW }\n', stderr: '' });
    const result = await definition.run({ device: 'Pixel_9', url: 'https://example.com/a?b=1#c' }, { signal: undefined });
    expect(result).toEqual({ url: 'https://example.com/a?b=1#c' });
    expect(runner.calls).toHaveLength(1);
    expect(runner.calls[0]?.args).toEqual(view("'https://example.com/a?b=1#c'"));
  });

  it.each([
    ['empty', ''],
    ['whitespace only', '   '],
    ['a control character', 'https://example.com/\u0007'],
    ['non-ASCII', 'https://example.com/é'],
    ['over-length', `https://example.com/${'a'.repeat(2048)}`],
  ])('rejects a URL that is %s with INVALID_ARGUMENT and no adb call', async (_label, url) => {
    const { runner, definition } = setup();
    const error = (await definition.run({ device: 'Pixel_9', url }, { signal: undefined }).then(
      () => undefined,
      (caught: unknown) => caught,
    )) as DomainError | undefined;
    expect(error?.code).toBe('INVALID_ARGUMENT');
    expect(error?.hint).toContain(URL_RULE);
    expect(runner.calls).toHaveLength(0);
  });

  it('requires a string device and url', () => {
    const { definition } = setup();
    expect(() => definition.run({ device: 'Pixel_9' }, { signal: undefined })).toThrow();
  });
});
