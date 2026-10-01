import { spawn as nodeSpawn, type ChildProcess } from 'node:child_process';
import { DomainError } from '../../domain/shared/errors.js';

export interface EmulatorExit {
  readonly exitCode: number | null;
  readonly signal: string | null;
  readonly stderrTail: string;
}

export interface EmulatorProcess {
  readonly name: string;
  readonly serial: string;
  readonly exited: Promise<EmulatorExit>;
}

export type SpawnFn = (
  command: string,
  args: string[],
  options: { shell: false; stdio: ['ignore', 'pipe', 'pipe'] },
) => ChildProcess;

export interface Timer {
  setTimeout(callback: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
}

const MAX_TAIL_LINES = 20;
const MAX_TAIL_CHARS = 4000;
const STOP_GRACE_MS = 5000;

const realTimer: Timer = {
  setTimeout: (callback, ms) => setTimeout(callback, ms),
  clearTimeout: (handle) => {
    clearTimeout(handle as NodeJS.Timeout);
  },
};

class TailBuffer {
  private lines: string[] = [];
  private partial = '';

  append(chunk: string): void {
    const parts = (this.partial + chunk).split('\n');
    this.partial = (parts.pop() ?? '').slice(-MAX_TAIL_CHARS);
    for (const line of parts) this.lines.push(line.replace(/\r$/, '').slice(-MAX_TAIL_CHARS));
    if (this.lines.length > MAX_TAIL_LINES) this.lines = this.lines.slice(-MAX_TAIL_LINES);
  }

  toString(): string {
    const all = this.partial === '' ? this.lines : [...this.lines, this.partial];
    return all.join('\n').slice(-MAX_TAIL_CHARS);
  }
}

interface Entry {
  readonly process: Promise<EmulatorProcess>;
  child: ChildProcess | undefined;
  handle: EmulatorProcess | undefined;
}

export class EmulatorProcessRegistry {
  private readonly entries = new Map<string, Entry>();

  constructor(
    private readonly spawn: SpawnFn = nodeSpawn,
    private readonly timer: Timer = realTimer,
  ) {}

  start(command: string, args: readonly string[], identity: { name: string; serial: string }): Promise<EmulatorProcess> {
    const existing = this.entries.get(identity.name);
    if (existing) return existing.process;

    const entry: Entry = { process: undefined as unknown as Promise<EmulatorProcess>, child: undefined, handle: undefined };
    const pending = new Promise<EmulatorProcess>((resolve, reject) => {
      const child = this.spawn(command, [...args], { shell: false, stdio: ['ignore', 'pipe', 'pipe'] });
      entry.child = child;
      const tail = new TailBuffer();
      const drain = (chunk: Buffer | string): void => tail.append(chunk.toString());
      child.stdout?.on('data', drain);
      child.stderr?.on('data', drain);

      let resolveExit!: (exit: EmulatorExit) => void;
      const exited = new Promise<EmulatorExit>((r) => {
        resolveExit = r;
      });
      const release = (): void => {
        entry.handle = undefined;
        if (this.entries.get(identity.name) === entry) this.entries.delete(identity.name);
      };

      child.once('spawn', () => {
        entry.handle = { name: identity.name, serial: identity.serial, exited };
        resolve(entry.handle);
      });
      child.once('error', (error: NodeJS.ErrnoException) => {
        release();
        if (error.code === 'ENOENT') {
          reject(
            new DomainError(
              'COMMAND_FAILED',
              'emulator binary not found',
              'Set ANDROID_HOME or add the Android SDK emulator directory to PATH.',
            ),
          );
        } else {
          reject(error);
        }
      });
      child.once('exit', (exitCode: number | null, signal: NodeJS.Signals | null) => {
        release();
        resolveExit({ exitCode, signal, stderrTail: tail.toString() });
      });
    });
    Object.assign(entry, { process: pending });
    this.entries.set(identity.name, entry);
    return pending;
  }

  findByName(name: string): EmulatorProcess | undefined {
    return this.entries.get(name)?.handle;
  }

  async stop(name: string): Promise<void> {
    const entry = this.entries.get(name);
    const child = entry?.child;
    if (!entry || !child) return;
    await new Promise<void>((resolve, reject) => {
      const handle = this.timer.setTimeout(() => {
        child.kill('SIGKILL');
      }, STOP_GRACE_MS);
      child.once('exit', () => {
        this.timer.clearTimeout(handle);
        resolve();
      });
      try {
        child.kill('SIGTERM');
      } catch (error) {
        this.timer.clearTimeout(handle);
        reject(error instanceof Error ? error : new Error(String(error)));
      }
    });
  }

  async stopAll(): Promise<void> {
    await Promise.allSettled([...this.entries.keys()].map((name) => this.stop(name)));
  }
}
