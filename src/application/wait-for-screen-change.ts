import type { DeviceCatalog } from '../domain/device/device-catalog.js';
import { DomainError } from '../domain/shared/errors.js';
import { foregroundAppChanged } from '../domain/screen/foreground-app-changed.js';
import type { ForegroundApp, ForegroundAppReader } from '../domain/screen/foreground-app-reader.js';
import { parseWaitLimits, screenChanged, screenSignalOf, type ScreenSignal } from '../domain/screen/screen-signal.js';
import type { UiTreeReader } from '../domain/ui/ui-tree-reader.js';
import type { BootedDevice } from '../domain/device/device.js';
import { lookUpBootedDevice } from './device-lookup.js';

export interface WaitForScreenChangeInput {
  readonly device: string;
  readonly timeoutMs?: number | undefined;
  readonly pollIntervalMs?: number | undefined;
  readonly signal?: AbortSignal | undefined;
}

export interface WaitOutcome {
  readonly changed: boolean;
  readonly waited_ms: number;
}

export class WaitForScreenChange {
  constructor(
    private readonly catalogs: readonly DeviceCatalog[],
    private readonly reader: UiTreeReader,
    private readonly foregroundAppReader: ForegroundAppReader,
    private readonly sleep: (ms: number) => Promise<void>,
    private readonly now: () => number,
  ) {}

  async execute(input: WaitForScreenChangeInput): Promise<WaitOutcome> {
    const { timeoutMs, pollIntervalMs } = parseWaitLimits(input);
    const signal = input.signal;
    signal?.throwIfAborted();
    const device = await lookUpBootedDevice(this.catalogs, input.device);
    const startedAt = this.now();
    const baselineApp = await this.foregroundAppReader.read(device);
    const baseline = screenSignalOf(await this.reader.read(device));
    for (;;) {
      signal?.throwIfAborted();
      const remaining = startedAt + timeoutMs - this.now();
      if (remaining <= 0) return { changed: false, waited_ms: this.now() - startedAt };
      await this.sleep(Math.min(pollIntervalMs, remaining));
      signal?.throwIfAborted();
      const app = await this.readAppDuringWait(device);
      if (app !== undefined && foregroundAppChanged(baselineApp, app)) {
        return { changed: true, waited_ms: this.now() - startedAt };
      }
      const current = await this.readDuringWait(device);
      if (current !== undefined && screenChanged(baseline, current)) {
        return { changed: true, waited_ms: this.now() - startedAt };
      }
    }
  }

  private async readAppDuringWait(device: BootedDevice): Promise<ForegroundApp | undefined> {
    try {
      return await this.foregroundAppReader.read(device);
    } catch (error) {
      if (error instanceof DomainError && (error.code === 'COMMAND_FAILED' || error.code === 'COMMAND_TIMEOUT' || error.code === 'UI_DUMP_FAILED')) return undefined;
      throw error;
    }
  }

  private async readDuringWait(device: BootedDevice): Promise<ScreenSignal | undefined> {
    try {
      return screenSignalOf(await this.reader.read(device));
    } catch (error) {
      if (error instanceof DomainError && error.code === 'UI_DUMP_FAILED') return undefined;
      throw error;
    }
  }
}
