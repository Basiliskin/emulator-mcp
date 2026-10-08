import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { FakeCommandRunner } from '../command/fake-command-runner.js';
import { DeviceId } from '../../domain/device/device-id.js';
import { editCapture } from './devicectl-capture-fixture.js';
import { IosPhysicalDeviceCatalog } from './ios-physical-device-catalog.js';

const fixture = (name: string): string =>
  readFileSync(new URL(`./__fixtures__/${name}`, import.meta.url), 'utf8');

const ARGS = ['devicectl', 'list', 'devices', '--quiet', '--json-output', '-'];
const UDID = '00008110-000C65C82132801E';

const catalogWith = (script: (runner: FakeCommandRunner) => FakeCommandRunner) => {
  const runner = script(new FakeCommandRunner());
  return { runner, catalog: new IosPhysicalDeviceCatalog(runner) };
};

describe('IosPhysicalDeviceCatalog', () => {
  it('lists the connected iPhone as a booted physical Device with its owner name', async () => {
    const { catalog, runner } = catalogWith((r) =>
      r.respondWith('xcrun', ARGS, { stdout: fixture('devicectl-list-devices.connected.json') }),
    );
    expect(await catalog.listDevices()).toEqual([
      {
        platform: 'ios',
        type: 'physical',
        name: undefined,
        displayName: 'Sergey Phone',
        address: DeviceId.parse(UDID),
        state: 'booted',
      },
    ]);
    expect(runner.calls).toEqual([{ command: 'xcrun', args: ARGS, timeoutMs: 15_000 }]);
  });

  it('lists nothing when no phone is connected', async () => {
    const { catalog } = catalogWith((r) =>
      r.respondWith('xcrun', ARGS, { stdout: fixture('devicectl-list-devices.none.json') }),
    );
    expect(await catalog.listDevices()).toEqual([]);
  });

  it('uses the marketing name when the owner name is unreadable', async () => {
    const json = editCapture((devices) => {
      for (const device of devices) {
        delete device.properties.state;
        delete device.deviceProperties;
      }
    });
    const { catalog } = catalogWith((r) => r.respondWith('xcrun', ARGS, { stdout: json }));
    expect(await catalog.listDevices()).toMatchObject([{ displayName: 'iPhone 13 Pro' }]);
  });

  it('skips a phone whose udid is not a safe device id', async () => {
    const json = editCapture((devices) => {
      for (const device of devices) device.properties.hardware.udid = '-bad udid';
    });
    const { catalog } = catalogWith((r) => r.respondWith('xcrun', ARGS, { stdout: json }));
    expect(await catalog.listDevices()).toEqual([]);
  });

  it('lists nothing on a machine without xcrun', async () => {
    const { catalog } = catalogWith((r) => r.failNotFound('xcrun', ARGS));
    expect(await catalog.listDevices()).toEqual([]);
  });

  it('reports a timeout as COMMAND_TIMEOUT', async () => {
    const { catalog } = catalogWith((r) => r.failTimeout('xcrun', ARGS));
    await expect(catalog.listDevices()).rejects.toMatchObject({ code: 'COMMAND_TIMEOUT' });
  });

  it('reports a non-zero exit as COMMAND_FAILED without the command output', async () => {
    const { catalog } = catalogWith((r) =>
      r.respondWith('xcrun', ARGS, { exitCode: 1, stdout: 'SECRET-OUT', stderr: 'SECRET-ERR' }),
    );
    const error = await catalog.listDevices().catch((e: unknown) => e);
    expect(error).toMatchObject({ code: 'COMMAND_FAILED', hint: expect.any(String) as string });
    expect((error as Error).message).not.toMatch(/SECRET/);
  });

  it('reports malformed JSON as COMMAND_FAILED', async () => {
    const { catalog } = catalogWith((r) => r.respondWith('xcrun', ARGS, { stdout: 'SECRET {' }));
    const error = await catalog.listDevices().catch((e: unknown) => e);
    expect(error).toMatchObject({ code: 'COMMAND_FAILED' });
    expect((error as Error).message).not.toMatch(/SECRET/);
  });
});
