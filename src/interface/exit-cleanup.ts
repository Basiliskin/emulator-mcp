import type { Timer } from '../infrastructure/process/emulator-process-registry.js';

export interface EventSource {
  on(event: string, listener: () => void): unknown;
}

export interface ExitCleanupDeps {
  readonly registry: { stopAll(): Promise<void> };
  readonly signals: EventSource;
  readonly stdin: EventSource;
  readonly exit: (code: number) => void;
  readonly timer?: Timer;
  readonly hardCapMs?: number;
}

const HARD_CAP_MS = 10_000;
const SIGINT_EXIT_CODE = 130;
const SIGTERM_EXIT_CODE = 143;

const realTimer: Timer = {
  setTimeout: (callback, ms) => setTimeout(callback, ms),
  clearTimeout: (handle) => {
    clearTimeout(handle as NodeJS.Timeout);
  },
};

export function installExitCleanup(deps: ExitCleanupDeps): void {
  const { registry, signals, stdin, exit } = deps;
  const timer = deps.timer ?? realTimer;
  const hardCapMs = deps.hardCapMs ?? HARD_CAP_MS;
  let started = false;

  const cleanupAndExit = async (code: number): Promise<void> => {
    if (started) return;
    started = true;
    let exited = false;
    const finish = (): void => {
      if (exited) return;
      exited = true;
      timer.clearTimeout(capHandle);
      exit(code);
    };
    const capHandle = timer.setTimeout(finish, hardCapMs);
    try {
      await registry.stopAll();
    } catch (error) {
      console.error('emulator-mcp: failed to stop emulators on exit', error);
    } finally {
      finish();
    }
  };

  const trigger = (code: number) => () => {
    void cleanupAndExit(code);
  };

  signals.on('SIGINT', trigger(SIGINT_EXIT_CODE));
  signals.on('SIGTERM', trigger(SIGTERM_EXIT_CODE));
  stdin.on('end', trigger(0));
  stdin.on('close', trigger(0));
}
