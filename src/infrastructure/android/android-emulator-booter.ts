import { DeviceId } from "../../domain/device/device-id.js";
import type { DeviceBooter } from "../../domain/device/device-booter.js";
import { DomainError } from "../../domain/shared/errors.js";
import type {
  EmulatorExit,
  EmulatorProcess,
  EmulatorProcessRegistry,
} from "../process/emulator-process-registry.js";
import type { Adb } from "./adb.js";
import { parseBootCompleted } from "./boot-completed-parser.js";

export interface AndroidEmulatorBooterConfig {
  readonly adb: Adb;
  readonly registry: EmulatorProcessRegistry;
  readonly emulatorPath: string;
  readonly bootTimeoutMs: number;
  readonly pollIntervalMs: number;
  readonly sleep: (ms: number) => Promise<void>;
  readonly now: () => number;
}

const FIRST_CONSOLE_PORT = 5554;
const LAST_CONSOLE_PORT = 5584;
const AVD_IN_USE = /same AVD|Another emulator instance is running/;

type WaitEvent =
  | { readonly kind: "tick" }
  | { readonly kind: "exit"; readonly exit: EmulatorExit }
  | { readonly kind: "abort" };

export class AndroidEmulatorBooter implements DeviceBooter {
  constructor(private readonly config: AndroidEmulatorBooterConfig) {}

  async startEmulator(name: DeviceId): Promise<DeviceId> {
    const tracked = this.config.registry.findByName(name);
    if (tracked) return DeviceId.parse(tracked.serial);

    const port = await this.freeConsolePort();
    const started = await this.config.registry.start(
      this.config.emulatorPath,
      ["-avd", name, "-port", String(port), "-no-snapshot-save"],
      {
        name: name,
        serial: `emulator-${String(port)}`,
      },
    );
    return DeviceId.parse(started.serial);
  }

  async waitUntilBooted(
    device: { readonly name: DeviceId; readonly address: DeviceId },
    options: { readonly signal?: AbortSignal | undefined },
  ): Promise<void> {
    const tracked = this.config.registry.findByName(device.name);
    const owned = tracked?.serial === device.address ? tracked : undefined;
    const deadline = this.config.now() + this.config.bootTimeoutMs;

    for (;;) {
      if (options.signal?.aborted) throw cancelled(device.address);
      if (await this.isBooted(device.address)) return;
      if (this.config.now() >= deadline) await this.failTimeout(device, owned);

      const event = await this.nextEvent(owned, options.signal);
      if (event.kind === "exit") throw earlyExit(device.name, event.exit);
      if (event.kind === "abort") throw cancelled(device.address);
    }
  }

  private async isBooted(serial: DeviceId): Promise<boolean> {
    try {
      const output = await this.config.adb.shell(serial, [
        "getprop",
        "sys.boot_completed",
      ]);
      return parseBootCompleted(output);
    } catch (error) {
      if (
        error instanceof DomainError &&
        (error.code === "COMMAND_TIMEOUT" || error.code === "DEVICE_NOT_BOOTED")
      ) {
        return false;
      }
      throw error;
    }
  }

  private async freeConsolePort(): Promise<number> {
    const used = new Set(
      (await this.config.adb.listEmulators()).map((row) => String(row.serial)),
    );
    for (let port = FIRST_CONSOLE_PORT; port <= LAST_CONSOLE_PORT; port += 2) {
      if (!used.has(`emulator-${String(port)}`)) return port;
    }
    throw new DomainError(
      "COMMAND_FAILED",
      `no free emulator console port in ${String(FIRST_CONSOLE_PORT)}-${String(LAST_CONSOLE_PORT)}`,
      "Shut down an emulator and try again.",
    );
  }

  private async failTimeout(
    device: { readonly address: DeviceId; readonly name: DeviceId },
    owned: EmulatorProcess | undefined,
  ): Promise<never> {
    if (owned) await this.config.registry.stop(device.name);
    const seconds = Math.round(this.config.bootTimeoutMs / 1000);
    throw new DomainError(
      "COMMAND_TIMEOUT",
      `${device.address} did not finish booting within ${String(seconds)} s`,
      `boot exceeded ${String(seconds)} s`,
    );
  }

  private nextEvent(
    owned: EmulatorProcess | undefined,
    signal: AbortSignal | undefined,
  ): Promise<WaitEvent> {
    const racers: Promise<WaitEvent>[] = [
      this.config
        .sleep(this.config.pollIntervalMs)
        .then((): WaitEvent => ({ kind: "tick" })),
    ];
    if (owned)
      racers.push(
        owned.exited.then((exit): WaitEvent => ({ kind: "exit", exit })),
      );
    let onAbort: (() => void) | undefined;
    if (signal) {
      racers.push(
        new Promise<WaitEvent>((resolve) => {
          onAbort = () => {
            resolve({ kind: "abort" });
          };
          if (signal.aborted) onAbort();
          else signal.addEventListener("abort", onAbort, { once: true });
        }),
      );
    }
    return Promise.race(racers).finally(() => {
      if (signal && onAbort) signal.removeEventListener("abort", onAbort);
    });
  }
}

const cancelled = (serial: DeviceId): DomainError =>
  new DomainError(
    "COMMAND_FAILED",
    `waiting for ${serial} to boot was cancelled`,
    "The emulator is still starting; call device_boot again to resume waiting.",
  );

function earlyExit(name: DeviceId, exit: EmulatorExit): DomainError {
  const how =
    exit.exitCode === null
      ? `signal ${exit.signal ?? "unknown"}`
      : `code ${String(exit.exitCode)}`;
  const tail = exit.stderrTail.trim();
  const hint = AVD_IN_USE.test(exit.stderrTail)
    ? "Another emulator is already using this AVD; boot it by its adb serial or shut that emulator down first."
    : "The emulator exited before boot completed; see the message for its output (check hardware acceleration).";
  return new DomainError(
    "COMMAND_FAILED",
    `emulator for ${name} exited with ${how} before boot completed${tail === "" ? "" : `:\n${tail}`}`,
    hint,
  );
}
