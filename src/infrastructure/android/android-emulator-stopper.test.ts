import { EventEmitter } from 'node:events';
import { readFileSync } from 'node:fs';
import type { ChildProcess } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { DeviceId } from '../../domain/device/device-id.js';
import { FakeCommandRunner } from '../command/fake-command-runner.js';
import { EmulatorProcessRegistry, type SpawnFn, type Timer } from '../process/emulator-process-registry.js';
import { AndroidEmulatorStopper } from './android-emulator-stopper.js';

const fixture = (file: string): string => readFileSync(new URL(`./__fixtures__/${file}`, import.meta.url), 'utf8');

const killOutput = (kase: string) => ({
  exitCode: Number(fixture(`adb-emu-kill.${kase}.exitcode.txt`).trim()),
  stdout: fixture(`adb-emu-kill.${kase}.stdout.txt`),
  stderr: fixture(`adb-emu-kill.${kase}.stderr.txt`),
});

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
const name = DeviceId.parse('Pixel');
const serial = DeviceId.parse('emulator-5554');
const KILL = ['-s', 'emulator-5554', 'emu', 'kill'];
const DEVICES = ['devices', '-l'];
const listed = 'List of devices attached\nemulator-5554          device product:sdk model:sdk\n';
const gone = 'List of devices attached\n';

function setup() {
  const children: FakeChild[] = [];
  const spawn: SpawnFn = () => {
    const child = new FakeChild();
    children.push(child);
    queueMicrotask(() => child.emit('spawn'));
    return child as unknown as ChildProcess;
  };
  const registry = new EmulatorProcessRegistry(spawn, idleTimer);
  const runner = new FakeCommandRunner();
  const clock = { t: 0 };
  const sleeps: number[] = [];
  const stopper = new AndroidEmulatorStopper({
    runner,
    registry,
    adbPath: 'adb',
    commandTimeoutMs: 30_000,
    shutdownTimeoutMs: 15_000,
    pollIntervalMs: 1000,
    sleep: (ms) => {
      sleeps.push(ms);
      clock.t += ms;
      return Promise.resolve();
    },
    now: () => clock.t,
  });
  const startTracked = async (): Promise<FakeChild> => {
    await registry.start('emulator', ['-avd', 'Pixel', '-port', '5554'], { name, serial });
    return children[0] as FakeChild;
  };
  return { stopper, registry, runner, clock, sleeps, startTracked };
}

const target = { name, serial };

describe('AndroidEmulatorStopper.shutDown', () => {
  it('runs adb emu kill through the runner with the command timeout', async () => {
    const { stopper, runner } = setup();
    runner.respondWith('adb', KILL, killOutput('success-hand-started'));
    runner.respondWith('adb', DEVICES, { stdout: gone });
    await stopper.shutDown(target);
    expect(runner.calls[0]).toEqual({ command: 'adb', args: KILL, timeoutMs: 30_000 });
  });

  it('confirms a hand-started emulator once the serial leaves adb devices, without touching the registry', async () => {
    const { stopper, runner, registry, sleeps } = setup();
    runner.respondWith('adb', KILL, killOutput('success-hand-started'));
    runner.respondWithSequence('adb', DEVICES, [{ stdout: listed }, { stdout: listed }, { stdout: gone }]);
    await stopper.shutDown(target);
    expect(sleeps).toEqual([1000, 1000]);
    expect(registry.findByName(name)).toBeUndefined();
  });

  it('confirms a server-started emulator when its tracked process ends by itself, leaving no registry entry', async () => {
    const { stopper, runner, registry, startTracked } = setup();
    const child = await startTracked();
    runner.respondWith('adb', KILL, killOutput('success-server-started'));
    runner.respondWithSequence('adb', DEVICES, [{ stdout: listed }, { stdout: gone }]);
    const originalRun = runner.run.bind(runner);
    runner.run = async (command, args, options) => {
      const output = await originalRun(command, args, options);
      if (args.includes('kill')) queueMicrotask(() => child.emit('exit', 0, null));
      return output;
    };
    await stopper.shutDown(target);
    expect(registry.findByName(name)).toBeUndefined();
    expect(child.signals).toEqual([]);
  });

  it('times out when the serial is gone but the tracked process has not exited by the deadline', async () => {
    const { stopper, runner, startTracked, registry } = setup();
    const child = await startTracked();
    runner.respondWith('adb', KILL, killOutput('success-server-started'));
    runner.respondWith('adb', DEVICES, { stdout: gone });
    await expect(stopper.shutDown(target)).rejects.toMatchObject({
      code: 'COMMAND_TIMEOUT',
      message: 'emulator-5554 did not shut down within 15 s',
    });
    expect(child.signals).toEqual([]);
    expect(registry.findByName(name)).toBeDefined();
  });

  it('treats the unknown-serial output as already gone', async () => {
    const { stopper, runner } = setup();
    runner.respondWith('adb', KILL, killOutput('unknown-serial'));
    runner.respondWith('adb', DEVICES, { stdout: gone });
    await expect(stopper.shutDown(target)).resolves.toBeUndefined();
  });

  it.each(['offline', 'offline-server-started'] as const)('stops a mid-boot emulator (%s fixture)', async (kase) => {
    const { stopper, runner } = setup();
    runner.respondWith('adb', KILL, killOutput(kase));
    runner.respondWithSequence('adb', DEVICES, [
      { stdout: 'List of devices attached\nemulator-5554          offline\n' },
      { stdout: gone },
    ]);
    await expect(stopper.shutDown(target)).resolves.toBeUndefined();
  });

  it('times out when the serial never leaves adb devices', async () => {
    const { stopper, runner, sleeps } = setup();
    runner.respondWith('adb', KILL, killOutput('success-hand-started'));
    runner.respondWith('adb', DEVICES, { stdout: listed });
    await expect(stopper.shutDown(target)).rejects.toMatchObject({ code: 'COMMAND_TIMEOUT' });
    expect(sleeps).toHaveLength(15);
  });

  it('maps a failing kill other than unknown-serial to COMMAND_FAILED', async () => {
    const { stopper, runner } = setup();
    runner.respondWith('adb', KILL, { exitCode: 1, stderr: 'adb: device offline\n' });
    await expect(stopper.shutDown(target)).rejects.toMatchObject({
      code: 'COMMAND_FAILED',
      message: 'adb emu kill exited with code 1: adb: device offline',
    });
  });

  it('maps a missing adb to ADB_NOT_FOUND', async () => {
    const { stopper, runner } = setup();
    runner.failNotFound('adb', KILL);
    await expect(stopper.shutDown(target)).rejects.toMatchObject({ code: 'ADB_NOT_FOUND' });
  });
});
