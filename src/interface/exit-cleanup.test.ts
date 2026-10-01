import { EventEmitter } from 'node:events';
import type { ChildProcess } from 'node:child_process';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { EmulatorProcessRegistry, type SpawnFn, type Timer } from '../infrastructure/process/emulator-process-registry.js';
import { installExitCleanup } from './exit-cleanup.js';

class FakeTimer implements Timer {
  readonly pending = new Map<number, { callback: () => void; ms: number }>();
  private next = 1;

  setTimeout(callback: () => void, ms: number): unknown {
    const id = this.next++;
    this.pending.set(id, { callback, ms });
    return id;
  }

  clearTimeout(handle: unknown): void {
    this.pending.delete(handle as number);
  }

  fireAll(): void {
    const entries = [...this.pending.values()];
    this.pending.clear();
    entries.forEach((entry) => {
      entry.callback();
    });
  }
}

class FakeChild extends EventEmitter {
  readonly stdout = new EventEmitter();
  readonly stderr = new EventEmitter();

  constructor(private readonly onKill: (signal: string) => void) {
    super();
  }

  kill(signal: string): boolean {
    this.onKill(signal);
    return true;
  }
}

function deferred() {
  let resolve!: () => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<void>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function setup(stopAll: () => Promise<void> = () => Promise.resolve()) {
  const events: string[] = [];
  const registry = {
    stopAll: vi.fn(() => {
      events.push('stopAll');
      return stopAll();
    }),
  };
  const signals = new EventEmitter();
  const stdin = new EventEmitter();
  const timer = new FakeTimer();
  const exit = vi.fn((code: number) => {
    events.push(`exit:${code}`);
  });
  installExitCleanup({ registry, signals, stdin, exit, timer });
  return { events, registry, signals, stdin, timer, exit };
}

const settle = () => new Promise<void>((resolve) => setImmediate(resolve));

afterEach(() => {
  vi.restoreAllMocks();
});

describe('installExitCleanup', () => {
  it.each([
    ['SIGINT', 'signals', 130],
    ['SIGTERM', 'signals', 143],
    ['end', 'stdin', 0],
    ['close', 'stdin', 0],
  ] as const)('%s runs stopAll first, then exits with %i', async (event, source, code) => {
    const stop = deferred();
    const env = setup(() => stop.promise);

    env[source].emit(event);
    await settle();
    expect(env.events).toEqual(['stopAll']);

    stop.resolve();
    await settle();
    expect(env.events).toEqual(['stopAll', `exit:${code}`]);
  });

  it('exits immediately after an instantly resolving stopAll and cancels the hard cap', async () => {
    const env = setup();
    env.stdin.emit('end');
    await settle();
    expect(env.events).toEqual(['stopAll', 'exit:0']);
    expect(env.timer.pending.size).toBe(0);
  });

  it('cleans up once when stdin emits end then close', async () => {
    const env = setup();
    env.stdin.emit('end');
    env.stdin.emit('close');
    await settle();
    expect(env.registry.stopAll).toHaveBeenCalledTimes(1);
    expect(env.events).toEqual(['stopAll', 'exit:0']);
  });

  it('lets the first trigger decide the exit code', async () => {
    const stop = deferred();
    const env = setup(() => stop.promise);
    env.signals.emit('SIGINT');
    env.signals.emit('SIGTERM');
    stop.resolve();
    await settle();
    expect(env.registry.stopAll).toHaveBeenCalledTimes(1);
    expect(env.exit).toHaveBeenCalledTimes(1);
    expect(env.exit).toHaveBeenCalledWith(130);
  });

  it('still exits, and reports via console.error, when stopAll rejects', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const env = setup(() => Promise.reject(new Error('boom')));
    env.signals.emit('SIGTERM');
    await settle();
    expect(env.events).toEqual(['stopAll', 'exit:143']);
    expect(errorSpy).toHaveBeenCalledTimes(1);
  });

  it('exits at the 10 s hard cap when stopAll never settles, and only once', async () => {
    const stop = deferred();
    const env = setup(() => stop.promise);
    env.stdin.emit('close');
    await settle();
    expect(env.exit).not.toHaveBeenCalled();
    expect([...env.timer.pending.values()].map((entry) => entry.ms)).toEqual([10_000]);

    env.timer.fireAll();
    expect(env.events).toEqual(['stopAll', 'exit:0']);

    stop.resolve();
    await settle();
    expect(env.exit).toHaveBeenCalledTimes(1);
  });

  it('signals every process started through a real registry before exit', async () => {
    const events: string[] = [];
    const children: FakeChild[] = [];
    const spawn: SpawnFn = () => {
      const child = new FakeChild((signal) => {
        events.push(`${signal}:${children.indexOf(child).toString()}`);
      });
      children.push(child);
      return child as unknown as ChildProcess;
    };
    const timer = new FakeTimer();
    const registry = new EmulatorProcessRegistry(spawn, timer);
    const starts = [
      registry.start('emulator', ['-avd', 'A'], { name: 'A', serial: 'emulator-5554' }),
      registry.start('emulator', ['-avd', 'B'], { name: 'B', serial: 'emulator-5556' }),
    ];
    children.forEach((child) => child.emit('spawn'));
    await Promise.all(starts);

    const signals = new EventEmitter();
    const exit = vi.fn((code: number) => {
      events.push(`exit:${code}`);
    });
    installExitCleanup({ registry, signals, stdin: new EventEmitter(), exit, timer });

    signals.emit('SIGTERM');
    await settle();
    expect(events).toEqual(['SIGTERM:0', 'SIGTERM:1']);
    expect(exit).not.toHaveBeenCalled();

    children.forEach((child) => child.emit('exit', 0, null));
    await settle();
    expect(events).toEqual(['SIGTERM:0', 'SIGTERM:1', 'exit:143']);
  });
});
