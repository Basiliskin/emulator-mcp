import { EventEmitter } from 'node:events';
import { readFileSync } from 'node:fs';
import type { ChildProcess } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { DeviceId } from '../../domain/device/device-id.js';
import { DomainError } from '../../domain/shared/errors.js';
import { FakeCommandRunner } from '../command/fake-command-runner.js';
import { EmulatorProcessRegistry, type SpawnFn, type Timer } from '../process/emulator-process-registry.js';
import { Adb } from './adb.js';
import { AndroidEmulatorBooter } from './android-emulator-booter.js';

const fixture = (file: string): string => readFileSync(new URL(`./__fixtures__/${file}`, import.meta.url), 'utf8');

class FakeChild extends EventEmitter {
  readonly stdout = new EventEmitter();
  readonly stderr = new EventEmitter();
  readonly signals: string[] = [];

  kill(signal: string): boolean {
    this.signals.push(signal);
    queueMicrotask(() => this.emit('exit', null, signal));
    return true;
  }
}

const idleTimer: Timer = { setTimeout: () => 0, clearTimeout: () => undefined };
const GETPROP = ['-s', 'emulator-5554', 'shell', 'getprop', 'sys.boot_completed'];
const name = DeviceId.parse('Pixel');
const serial = DeviceId.parse('emulator-5554');
const DEVICES_HEADER = 'List of devices attached\n';

function setup(options: { sleepNever?: boolean; autoSpawn?: boolean } = {}) {
  const children: FakeChild[] = [];
  const spawned: { command: string; args: string[] }[] = [];
  const spawn: SpawnFn = (command, args) => {
    const child = new FakeChild();
    children.push(child);
    spawned.push({ command, args });
    if (options.autoSpawn !== false) queueMicrotask(() => child.emit('spawn'));
    return child as unknown as ChildProcess;
  };
  const registry = new EmulatorProcessRegistry(spawn, idleTimer);
  const runner = new FakeCommandRunner();
  const clock = { t: 0 };
  const sleeps: number[] = [];
  const sleep = (ms: number): Promise<void> => {
    sleeps.push(ms);
    if (options.sleepNever) return new Promise<void>(() => undefined);
    clock.t += ms;
    return Promise.resolve();
  };
  const booter = new AndroidEmulatorBooter({
    adb: new Adb(runner, { adbPath: 'adb', commandTimeoutMs: 30_000 }),
    registry,
    emulatorPath: 'emulator',
    bootTimeoutMs: 120_000,
    pollIntervalMs: 1000,
    sleep,
    now: () => clock.t,
  });
  return { booter, registry, runner, children, spawned, sleeps, clock };
}

const flush = (): Promise<void> => new Promise((resolve) => setImmediate(resolve));

const devicesWith = (...rows: string[]): string => DEVICES_HEADER + rows.map((row) => `${row}\n`).join('');

describe('AndroidEmulatorBooter.startEmulator', () => {
  it('spawns emulator with an exact argument array on the lowest free console port', async () => {
    const { booter, runner, spawned } = setup();
    runner.respondWith('adb', ['devices', '-l'], { stdout: DEVICES_HEADER });
    await expect(booter.startEmulator(name)).resolves.toEqual(serial);
    expect(spawned).toEqual([{ command: 'emulator', args: ['-avd', 'Pixel', '-port', '5554', '-no-snapshot-save'] }]);
  });

  it('skips console ports already used by a running emulator', async () => {
    const { booter, runner, spawned } = setup();
    runner.respondWith('adb', ['devices', '-l'], {
      stdout: devicesWith('emulator-5554 device product:x'),
    });
    await expect(booter.startEmulator(name)).resolves.toEqual(DeviceId.parse('emulator-5556'));
    expect(spawned[0]?.args).toEqual(['-avd', 'Pixel', '-port', '5556', '-no-snapshot-save']);
    expect(spawned[0]?.args).not.toContain('-read-only');
  });

  it('reuses an already tracked AVD without listing devices or spawning again', async () => {
    const { booter, runner, spawned } = setup();
    runner.respondWith('adb', ['devices', '-l'], { stdout: DEVICES_HEADER });
    await booter.startEmulator(name);
    const calls = runner.calls.length;
    await expect(booter.startEmulator(name)).resolves.toEqual(serial);
    expect(spawned).toHaveLength(1);
    expect(runner.calls).toHaveLength(calls);
  });

  it('spawns once and returns one serial for two overlapping starts of the same AVD', async () => {
    const { booter, runner, spawned } = setup();
    runner.respondWith('adb', ['devices', '-l'], { stdout: DEVICES_HEADER });
    const [first, second] = await Promise.all([booter.startEmulator(name), booter.startEmulator(name)]);
    expect(first).toEqual(second);
    expect(spawned).toHaveLength(1);
  });

  it('fails when every console port is taken', async () => {
    const { booter, runner } = setup();
    const rows = Array.from({ length: 16 }, (_, i) => `emulator-${String(5554 + i * 2)} device`);
    runner.respondWith('adb', ['devices', '-l'], {
      stdout: devicesWith(...rows),
    });
    await expect(booter.startEmulator(name)).rejects.toMatchObject({
      code: 'COMMAND_FAILED',
    });
  });

  it('maps a missing emulator binary to COMMAND_FAILED', async () => {
    const { booter, runner, children } = setup({ autoSpawn: false });
    runner.respondWith('adb', ['devices', '-l'], { stdout: DEVICES_HEADER });
    const started = booter.startEmulator(name);
    await flush();
    children[0]?.emit('error', Object.assign(new Error('x'), { code: 'ENOENT' }));
    await expect(started).rejects.toMatchObject({
      code: 'COMMAND_FAILED',
      message: 'emulator binary not found',
    });
  });

});

describe('AndroidEmulatorBooter.startEmulator when adb devices fails', () => {
  it('fails with COMMAND_FAILED and never starts an emulator', async () => {
    const { booter, runner, spawned } = setup();
    runner.respondWith('adb', ['devices', '-l'], { exitCode: 1, stderr: 'adb server is out of date' });
    await expect(booter.startEmulator(name)).rejects.toMatchObject({ code: 'COMMAND_FAILED' });
    expect(spawned).toHaveLength(0);
  });
});

describe('AndroidEmulatorBooter.waitUntilBooted', () => {
  const offline = {
    exitCode: Number(fixture('getprop-boot-completed.offline.exitcode.txt').trim()),
    stdout: fixture('getprop-boot-completed.offline.stdout.txt'),
    stderr: fixture('getprop-boot-completed.offline.stderr.txt'),
  };
  const booting = {
    stdout: fixture('getprop-boot-completed.booting.stdout.txt'),
  };
  const booted = {
    stdout: fixture('getprop-boot-completed.booted.stdout.txt'),
  };

  it('resolves after the offline, empty, then 1 sequence from the captured fixtures', async () => {
    const { booter, runner, sleeps } = setup();
    runner.respondWithSequence('adb', GETPROP, [offline, booting, booted]);
    await booter.waitUntilBooted({ name, address: serial }, {});
    expect(runner.calls).toHaveLength(3);
    expect(sleeps).toEqual([1000, 1000]);
  });

  it('treats a per-command timeout as not yet booted', async () => {
    const { booter, runner } = setup();
    runner.respondWithSequence('adb', GETPROP, [new DomainError('COMMAND_TIMEOUT', 'adb timed out'), booting, booted]);
    await expect(booter.waitUntilBooted({ name, address: serial }, {})).resolves.toBeUndefined();
    expect(runner.calls).toHaveLength(3);
  });


  it.each([
    ['COMMAND_FAILED', new DomainError('COMMAND_FAILED', 'adb broke')],
    ['a plain Error', new Error('boom')],
  ])('lets %s from the runner escape instead of polling on', async (_, failure) => {
    const { booter, runner } = setup();
    runner.respondWithSequence('adb', GETPROP, [failure]);
    await expect(booter.waitUntilBooted({ name, address: serial }, {})).rejects.toBe(failure);
  });

  async function startOwned(ctx: ReturnType<typeof setup>): Promise<void> {
    ctx.runner.respondWith('adb', ['devices', '-l'], {
      stdout: DEVICES_HEADER,
    });
    await ctx.booter.startEmulator(name);
  }

  it('stops an owned process on boot timeout and reports COMMAND_TIMEOUT', async () => {
    const ctx = setup();
    await startOwned(ctx);
    ctx.runner.respondWith('adb', GETPROP, booting);
    await expect(ctx.booter.waitUntilBooted({ name, address: serial }, {})).rejects.toMatchObject({
      code: 'COMMAND_TIMEOUT',
      hint: 'boot exceeded 120 s',
    });
    expect(ctx.children[0]?.signals).toEqual(['SIGTERM']);
    expect(ctx.registry.findByName('Pixel')).toBeUndefined();
  });

  it('stops nothing on boot timeout for a device the server did not start', async () => {
    const ctx = setup();
    await startOwned(ctx);
    const foreign = DeviceId.parse('emulator-5556');
    ctx.runner.respondWith('adb', ['-s', 'emulator-5556', 'shell', 'getprop', 'sys.boot_completed'], booting);
    await expect(ctx.booter.waitUntilBooted({ name, address: foreign }, {})).rejects.toMatchObject({
      code: 'COMMAND_TIMEOUT',
    });
    expect(ctx.children[0]?.signals).toEqual([]);
    expect(ctx.registry.findByName('Pixel')).toBeDefined();
  });

  it('stops nothing on boot timeout for a device with no tracked process', async () => {
    const ctx = setup();
    ctx.runner.respondWith('adb', GETPROP, booting);
    await expect(ctx.booter.waitUntilBooted({ name, address: serial }, {})).rejects.toMatchObject({ code: 'COMMAND_TIMEOUT' });
    expect(ctx.children).toHaveLength(0);
  });

  it('fails fast with the captured text and an in-use hint when the emulator exits early', async () => {
    const ctx = setup({ sleepNever: true });
    await startOwned(ctx);
    ctx.runner.respondWith('adb', GETPROP, offline);
    const text = fixture('emulator-avd.same-avd-same-port.txt');
    const waiting = ctx.booter.waitUntilBooted({ name, address: serial }, {});
    ctx.children[0]?.stdout.emit('data', Buffer.from(text));
    ctx.children[0]?.emit('exit', 1, null);
    const error = (await waiting.catch((e: unknown) => e)) as DomainError;
    expect(error).toBeInstanceOf(DomainError);
    expect(error.code).toBe('COMMAND_FAILED');
    expect(error.message).toContain('code 1');
    expect(error.message).toContain('Running multiple emulators with the same AVD');
    expect(error.hint).toContain('already using this AVD');
  });

  it('uses the in-use hint for the captured read-only port text and a generic hint otherwise', async () => {
    const readOnly = setup({ sleepNever: true });
    await startOwned(readOnly);
    readOnly.runner.respondWith('adb', GETPROP, offline);
    const first = readOnly.booter.waitUntilBooted({ name, address: serial }, {});
    readOnly.children[0]?.stdout.emit('data', Buffer.from(fixture('emulator-avd.port-in-use-read-only.txt')));
    readOnly.children[0]?.emit('exit', 1, null);
    await expect(first).rejects.toMatchObject({
      hint: expect.stringContaining('already using this AVD') as unknown,
    });

    const generic = setup({ sleepNever: true });
    await startOwned(generic);
    generic.runner.respondWith('adb', GETPROP, offline);
    const second = generic.booter.waitUntilBooted({ name, address: serial }, {});
    generic.children[0]?.stdout.emit('data', Buffer.from('PANIC: missing hypervisor\n'));
    generic.children[0]?.emit('exit', 2, null);
    await expect(second).rejects.toMatchObject({
      code: 'COMMAND_FAILED',
      hint: expect.stringContaining('hardware acceleration') as unknown,
    });
  });

  it('stops waiting when the signal aborts but leaves the process tracked', async () => {
    const ctx = setup({ sleepNever: true });
    await startOwned(ctx);
    ctx.runner.respondWith('adb', GETPROP, booting);
    const controller = new AbortController();
    const waiting = ctx.booter.waitUntilBooted({ name, address: serial }, { signal: controller.signal });
    await flush();
    controller.abort();
    await expect(waiting).rejects.toMatchObject({ code: 'COMMAND_FAILED' });
    expect(ctx.children[0]?.signals).toEqual([]);
    expect(ctx.registry.findByName('Pixel')).toBeDefined();
  });

  it('rejects immediately when the signal is already aborted', async () => {
    const ctx = setup();
    ctx.runner.respondWith('adb', GETPROP, booted);
    await expect(ctx.booter.waitUntilBooted({ name, address: serial }, { signal: AbortSignal.abort() })).rejects.toMatchObject({
      code: 'COMMAND_FAILED',
    });
    expect(ctx.runner.calls).toHaveLength(0);
  });
});
