import { EventEmitter } from 'node:events';
import type { ChildProcess } from 'node:child_process';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DomainError } from '../../domain/shared/errors.js';
import { EmulatorProcessRegistry, type SpawnFn, type Timer } from './emulator-process-registry.js';

class FakeChild extends EventEmitter {
  readonly stdout = new EventEmitter();
  readonly stderr = new EventEmitter();
  readonly signals: string[] = [];
  killThrows = false;

  kill(signal: string): boolean {
    if (this.killThrows) throw new Error('kill failed');
    this.signals.push(signal);
    return true;
  }
}

class FakeTimer implements Timer {
  readonly pending = new Map<number, () => void>();
  private next = 1;

  setTimeout(callback: () => void): unknown {
    const id = this.next++;
    this.pending.set(id, callback);
    return id;
  }

  clearTimeout(handle: unknown): void {
    this.pending.delete(handle as number);
  }

  fireAll(): void {
    const callbacks = [...this.pending.values()];
    this.pending.clear();
    callbacks.forEach((callback) => {
      callback();
    });
  }
}

function setup() {
  const children: FakeChild[] = [];
  const calls: { command: string; args: string[]; options: unknown }[] = [];
  const spawn: SpawnFn = (command, args, options) => {
    const child = new FakeChild();
    children.push(child);
    calls.push({ command, args, options });
    return child as unknown as ChildProcess;
  };
  const timer = new FakeTimer();
  return { registry: new EmulatorProcessRegistry(spawn, timer), children, calls, timer };
}

const identity = { name: 'Pixel', serial: 'emulator-5554' };

afterEach(() => {
  vi.restoreAllMocks();
});

describe('EmulatorProcessRegistry.start', () => {
  it('spawns with no shell, an unchanged argument array and piped output', async () => {
    const { registry, children, calls } = setup();
    const args = ['-avd', 'My AVD;rm', '-port', '5554'];
    const started = registry.start('emulator', args, identity);
    children[0]?.emit('spawn');
    const process = await started;
    expect(process).toMatchObject(identity);
    expect(calls).toEqual([
      { command: 'emulator', args, options: { shell: false, stdio: ['ignore', 'pipe', 'pipe'] } },
    ]);
  });

  it('maps ENOENT to COMMAND_FAILED and releases the name', async () => {
    const { registry, children, calls } = setup();
    const started = registry.start('emulator', [], identity);
    children[0]?.emit('error', Object.assign(new Error('x'), { code: 'ENOENT' }));
    await expect(started).rejects.toMatchObject({ code: 'COMMAND_FAILED', hint: expect.stringContaining('ANDROID_HOME') as unknown });
    await expect(started).rejects.toBeInstanceOf(DomainError);
    expect(registry.findByName('Pixel')).toBeUndefined();
    void registry.start('emulator', [], identity).catch(() => undefined);
    expect(calls).toHaveLength(2);
  });

  it('returns the same process for a second start after the first resolved', async () => {
    const { registry, children, calls } = setup();
    const first = registry.start('emulator', [], identity);
    children[0]?.emit('spawn');
    const second = registry.start('other', ['x'], { name: 'Pixel', serial: 'emulator-5556' });
    expect(await second).toBe(await first);
    expect((await second).serial).toBe('emulator-5554');
    expect(calls).toHaveLength(1);
  });

  it('spawns once for overlapping starts of the same name', async () => {
    const { registry, children, calls } = setup();
    const first = registry.start('emulator', [], identity);
    const second = registry.start('emulator', [], identity);
    children[0]?.emit('spawn');
    expect(await second).toBe(await first);
    expect(calls).toHaveLength(1);
  });

  it('finds the process only between spawn and exit, then allows a new start', async () => {
    const { registry, children, calls } = setup();
    const started = registry.start('emulator', [], identity);
    expect(registry.findByName('Pixel')).toBeUndefined();
    children[0]?.emit('spawn');
    const process = await started;
    expect(registry.findByName('Pixel')).toBe(process);
    children[0]?.emit('exit', 1, null);
    expect(registry.findByName('Pixel')).toBeUndefined();
    await expect(process.exited).resolves.toEqual({ exitCode: 1, signal: null, stderrTail: '' });
    void registry.start('emulator', [], identity);
    expect(calls).toHaveLength(2);
  });
});

describe('EmulatorProcessRegistry output', () => {
  async function started() {
    const ctx = setup();
    const promise = ctx.registry.start('emulator', [], identity);
    const child = ctx.children[0] as FakeChild;
    child.emit('spawn');
    return { ...ctx, child, process: await promise };
  }

  it('keeps only the last 20 lines of stderr', async () => {
    const { child, process } = await started();
    child.stderr.emit('data', Buffer.from(Array.from({ length: 30 }, (_, i) => `line ${i + 1}\n`).join('')));
    child.emit('exit', 1, null);
    const lines = (await process.exited).stderrTail.split('\n');
    expect(lines).toHaveLength(20);
    expect(lines[0]).toBe('line 11');
    expect(lines[19]).toBe('line 30');
  });

  it('caps a huge single line at 4000 characters', async () => {
    const { child, process } = await started();
    child.stderr.emit('data', Buffer.from('x'.repeat(10000)));
    child.emit('exit', 1, null);
    expect((await process.exited).stderrTail.length).toBeLessThanOrEqual(4000);
  });

  it('joins a line split across chunks and captures stdout too', async () => {
    const { child, process } = await started();
    child.stdout.emit('data', Buffer.from('FATAL: multiple emul'));
    child.stdout.emit('data', Buffer.from('ators\r\n'));
    child.emit('exit', 1, null);
    expect((await process.exited).stderrTail).toBe('FATAL: multiple emulators');
  });

  it('writes nothing to stdout or console.error', async () => {
    const out = vi.spyOn(globalThis.process.stdout, 'write').mockReturnValue(true);
    const err = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { child } = await started();
    child.stderr.emit('data', Buffer.from('secret emulator text\n'));
    child.stdout.emit('data', Buffer.from('more text\n'));
    expect(out).not.toHaveBeenCalled();
    expect(err).not.toHaveBeenCalled();
  });
});

describe('EmulatorProcessRegistry.stop', () => {
  async function startNamed(ctx: ReturnType<typeof setup>, name: string) {
    const promise = ctx.registry.start('emulator', [], { name, serial: `serial-${name}` });
    ctx.children[ctx.children.length - 1]?.emit('spawn');
    await promise;
    return ctx.children[ctx.children.length - 1] as FakeChild;
  }

  it('sends SIGTERM, then SIGKILL only after the grace period', async () => {
    const ctx = setup();
    const child = await startNamed(ctx, 'A');
    const stopping = ctx.registry.stop('A');
    expect(child.signals).toEqual(['SIGTERM']);
    ctx.timer.fireAll();
    expect(child.signals).toEqual(['SIGTERM', 'SIGKILL']);
    child.emit('exit', null, 'SIGKILL');
    await stopping;
  });

  it('never sends SIGKILL and clears the timer when the child exits in time', async () => {
    const ctx = setup();
    const child = await startNamed(ctx, 'A');
    const stopping = ctx.registry.stop('A');
    child.emit('exit', 0, 'SIGTERM');
    await stopping;
    expect(ctx.timer.pending.size).toBe(0);
    ctx.timer.fireAll();
    expect(child.signals).toEqual(['SIGTERM']);
  });

  it('is a no-op for an unknown name', async () => {
    const ctx = setup();
    await expect(ctx.registry.stop('nope')).resolves.toBeUndefined();
  });

  it('stopAll resolves with zero entries', async () => {
    await expect(setup().registry.stopAll()).resolves.toBeUndefined();
  });

  it('stopAll signals every child before any has exited', async () => {
    const ctx = setup();
    const a = await startNamed(ctx, 'A');
    const b = await startNamed(ctx, 'B');
    const stopping = ctx.registry.stopAll();
    expect(a.signals).toEqual(['SIGTERM']);
    expect(b.signals).toEqual(['SIGTERM']);
    a.emit('exit', 0, 'SIGTERM');
    b.emit('exit', 0, 'SIGTERM');
    await stopping;
  });

  it('stopAll resolves and signals the others when one kill throws', async () => {
    const ctx = setup();
    const a = await startNamed(ctx, 'A');
    const b = await startNamed(ctx, 'B');
    a.killThrows = true;
    const stopping = ctx.registry.stopAll();
    expect(b.signals).toEqual(['SIGTERM']);
    b.emit('exit', 0, 'SIGTERM');
    await expect(stopping).resolves.toBeUndefined();
    expect(ctx.timer.pending.size).toBe(0);
  });
});
