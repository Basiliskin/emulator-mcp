import { DeviceId } from '../../domain/device/device-id.js';
import type { DeviceBooter } from '../../domain/device/device-booter.js';
import { DomainError } from '../../domain/shared/errors.js';
import type { CommandRunner } from '../command/command-runner.js';
import type { EmulatorExit, EmulatorProcess, EmulatorProcessRegistry } from '../process/emulator-process-registry.js';
import { parseAdbDevices } from './adb-devices-parser.js';
import { runAdb } from './android-device-catalog.js';
import { parseBootCompleted } from './boot-completed-parser.js';

export interface AndroidEmulatorBooterConfig {
  readonly runner: CommandRunner;
  readonly registry: EmulatorProcessRegistry;
  readonly adbPath: string;
  readonly emulatorPath: string;
  readonly commandTimeoutMs: number;
  readonly bootTimeoutMs: number;
  readonly pollIntervalMs: number;
  readonly sleep: (ms: number) => Promise<void>;
  readonly now: () => number;
}

const FIRST_CONSOLE_PORT = 5554;
const LAST_CONSOLE_PORT = 5584;
const AVD_IN_USE = /same AVD|Another emulator instance is running/;

type WaitEvent =
  { readonly kind: 'tick' } | { readonly kind: 'exit'; readonly exit: EmulatorExit } | { readonly kind: 'abort' };

export class AndroidEmulatorBooter implements DeviceBooter {
  constructor(private readonly config: AndroidEmulatorBooterConfig) {}

  async startEmulator(name: DeviceId): Promise<DeviceId> {
    const tracked = this.config.registry.findByName(name);
    if (tracked) return DeviceId.parse(tracked.serial);

    const port = await this.freeConsolePort();
    const started = await this.config.registry.start(this.config.emulatorPath, ['-avd', name, '-port', String(port)], {
      name: name,
      serial: `emulator-${String(port)}`,
    });
    return DeviceId.parse(started.serial);
  }

  async waitUntilBooted(
    device: { readonly name: DeviceId; readonly serial: DeviceId },
    options: { readonly signal?: AbortSignal | undefined },
  ): Promise<void> {
    const tracked = this.config.registry.findByName(device.name);
    const owned = tracked?.serial === device.serial ? tracked : undefined;
    const deadline = this.config.now() + this.config.bootTimeoutMs;

    for (;;) {
      if (options.signal?.aborted) throw cancelled(device.serial);
      if (await this.isBooted(device.serial)) return;
      if (this.config.now() >= deadline) await this.failTimeout(device, owned);

      const event = await this.nextEvent(owned, options.signal);
      if (event.kind === 'exit') throw earlyExit(device.name, event.exit);
      if (event.kind === 'abort') throw cancelled(device.serial);
    }
  }

  private async isBooted(serial: DeviceId): Promise<boolean> {
    try {
      const output = await runAdb(this.config.runner, this.config, [
        '-s',
        serial,
        'shell',
        'getprop',
        'sys.boot_completed',
      ]);
      return parseBootCompleted(output);
    } catch (error) {
      if (error instanceof DomainError && error.code === 'COMMAND_TIMEOUT') return false;
      throw error;
    }
  }

  private async freeConsolePort(): Promise<number> {
    const output = await runAdb(this.config.runner, this.config, ['devices', '-l']);
    const used = new Set(parseAdbDevices(output.stdout).map((row) => row.serial));
    for (let port = FIRST_CONSOLE_PORT; port <= LAST_CONSOLE_PORT; port += 2) {
      if (!used.has(`emulator-${String(port)}`)) return port;
    }
    throw new DomainError(
      'COMMAND_FAILED',
      `no free emulator console port in ${String(FIRST_CONSOLE_PORT)}-${String(LAST_CONSOLE_PORT)}`,
      'Shut down an emulator and try again.',
    );
  }

  private async failTimeout(
    device: { readonly serial: DeviceId; readonly name: DeviceId },
    owned: EmulatorProcess | undefined,
  ): Promise<never> {
    if (owned) await this.config.registry.stop(device.name);
    const seconds = Math.round(this.config.bootTimeoutMs / 1000);
    throw new DomainError(
      'COMMAND_TIMEOUT',
      `${device.serial} did not finish booting within ${String(seconds)} s`,
      `boot exceeded ${String(seconds)} s`,
    );
  }

  private nextEvent(owned: EmulatorProcess | undefined, signal: AbortSignal | undefined): Promise<WaitEvent> {
    const racers: Promise<WaitEvent>[] = [
      this.config.sleep(this.config.pollIntervalMs).then((): WaitEvent => ({ kind: 'tick' })),
    ];
    if (owned) racers.push(owned.exited.then((exit): WaitEvent => ({ kind: 'exit', exit })));
    let onAbort: (() => void) | undefined;
    if (signal) {
      racers.push(
        new Promise<WaitEvent>((resolve) => {
          onAbort = () => {
            resolve({ kind: 'abort' });
          };
          if (signal.aborted) onAbort();
          else signal.addEventListener('abort', onAbort, { once: true });
        }),
      );
    }
    return Promise.race(racers).finally(() => {
      if (signal && onAbort) signal.removeEventListener('abort', onAbort);
    });
  }
}

const cancelled = (serial: DeviceId): DomainError =>
  new DomainError(
    'COMMAND_FAILED',
    `waiting for ${serial} to boot was cancelled`,
    'The emulator is still starting; call device_boot again to resume waiting.',
  );

function earlyExit(name: DeviceId, exit: EmulatorExit): DomainError {
  const how = exit.exitCode === null ? `signal ${exit.signal ?? 'unknown'}` : `code ${String(exit.exitCode)}`;
  const tail = exit.stderrTail.trim();
  const hint = AVD_IN_USE.test(exit.stderrTail)
    ? 'Another emulator is already using this AVD; boot it by its adb serial or shut that emulator down first.'
    : 'The emulator exited before boot completed; see the message for its output (check hardware acceleration).';
  return new DomainError(
    'COMMAND_FAILED',
    `emulator for ${name} exited with ${how} before boot completed${tail === '' ? '' : `:\n${tail}`}`,
    hint,
  );
}
