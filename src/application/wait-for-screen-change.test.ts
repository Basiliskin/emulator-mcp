import { describe, expect, it } from 'vitest';
import type { DeviceCatalog } from '../domain/device/device-catalog.js';
import { DeviceId } from '../domain/device/device-id.js';
import type { Device } from '../domain/device/device.js';
import { DomainError } from '../domain/shared/errors.js';
import type { ForegroundApp, ForegroundAppReader } from '../domain/screen/foreground-app-reader.js';
import type { UiTree } from '../domain/ui/ui-tree.js';
import type { UiTreeReader } from '../domain/ui/ui-tree-reader.js';
import { WaitForScreenChange } from './wait-for-screen-change.js';

const NAME = 'Medium_Phone_API_36.1';
const SERIAL = 'emulator-5554';

function device(state: Device['state']): Device {
  if (state === 'shutdown') return { platform: 'android', type: 'emulator', name: DeviceId.parse(NAME), state };
  return { platform: 'android', type: 'emulator', name: DeviceId.parse(NAME), address: DeviceId.parse(SERIAL), state };
}

function catalog(devices: Device[]): DeviceCatalog {
  return { listDevices: () => Promise.resolve(devices) };
}

function treeWith(text: string): UiTree {
  return {
    screenSize: { width: 1080, height: 2400 },
    elements: [{ bounds: { left: 0, top: 0, right: 10, bottom: 10 }, text, type: 'android.widget.TextView', id: 'x' }],
  };
}

type Step = string | Error;
type AppStep = ForegroundApp | Error;

const SETTINGS = { package: 'com.android.settings', activity: '.Settings' };
const LAUNCHER = { package: 'com.android.launcher3', activity: '.Launcher' };

interface Harness {
  readonly wait: WaitForScreenChange;
  readonly log: string[];
  readonly clock: { t: number };
  readonly reads: { count: number; inFlight: number; maxInFlight: number };
  readonly focusReads: { count: number };
}

function harness(
  steps: (clockMs: number) => Step,
  state: Device['state'] = 'booted',
  apps: (clockMs: number) => AppStep = () => SETTINGS,
): Harness {
  const clock = { t: 0 };
  const log: string[] = [];
  const reads = { count: 0, inFlight: 0, maxInFlight: 0 };
  const focusReads = { count: 0 };
  const foreground: ForegroundAppReader = {
    read() {
      focusReads.count += 1;
      log.push('focus');
      const step = apps(clock.t);
      return step instanceof Error ? Promise.reject(step) : Promise.resolve(step);
    },
  };
  const reader: UiTreeReader = {
    async read() {
      reads.count += 1;
      reads.inFlight += 1;
      reads.maxInFlight = Math.max(reads.maxInFlight, reads.inFlight);
      log.push('read');
      await Promise.resolve();
      reads.inFlight -= 1;
      const step = steps(clock.t);
      if (step instanceof Error) throw step;
      return treeWith(step);
    },
  };
  const sleep = (ms: number): Promise<void> => {
    log.push(`sleep ${String(ms)}`);
    clock.t += ms;
    return Promise.resolve();
  };
  return { wait: new WaitForScreenChange([catalog([device(state)])], reader, foreground, sleep, () => clock.t), log, clock, reads, focusReads };
}

describe('WaitForScreenChange', () => {
  it('returns changed with the elapsed time on the first differing poll', async () => {
    const h = harness((t) => (t >= 5000 ? 'after' : 'before'));
    const outcome = await h.wait.execute({ device: SERIAL, timeoutMs: 10_000, pollIntervalMs: 2500 });
    expect(outcome).toEqual({ changed: true, waited_ms: 5000 });
  });

  it('reads the Baseline before the first sleep and reads sequentially', async () => {
    const h = harness((t) => (t >= 2500 ? 'after' : 'before'));
    await h.wait.execute({ device: SERIAL, timeoutMs: 10_000, pollIntervalMs: 2500 });
    expect(h.log).toEqual(['focus', 'read', 'sleep 2500', 'focus', 'read']);
    expect(h.reads.maxInFlight).toBe(1);
  });

  it('resolves changed false exactly at the deadline when nothing changes', async () => {
    const h = harness(() => 'same');
    const outcome = await h.wait.execute({ device: SERIAL, timeoutMs: 10_000, pollIntervalMs: 2500 });
    expect(outcome).toEqual({ changed: false, waited_ms: 10_000 });
    expect(h.reads.count).toBe(5);
  });

  it('shortens the last sleep so the deadline is not overshot by the pause', async () => {
    const h = harness(() => 'same');
    const outcome = await h.wait.execute({ device: SERIAL, timeoutMs: 1000, pollIntervalMs: 600 });
    expect(outcome).toEqual({ changed: false, waited_ms: 1000 });
    expect(h.log).toEqual(['focus', 'read', 'sleep 600', 'focus', 'read', 'sleep 400', 'focus', 'read']);
  });

  it('counts a change that lands exactly at the deadline', async () => {
    const h = harness((t) => (t >= 10_000 ? 'after' : 'before'));
    const outcome = await h.wait.execute({ device: SERIAL, timeoutMs: 10_000, pollIntervalMs: 2500 });
    expect(outcome).toEqual({ changed: true, waited_ms: 10_000 });
  });

  it('retries UI_DUMP_FAILED during polling and still reports a later change', async () => {
    const failure = new DomainError('UI_DUMP_FAILED', 'dump failed');
    const h = harness((t) => (t === 0 ? 'before' : t < 7500 ? failure : 'after'));
    const outcome = await h.wait.execute({ device: SERIAL, timeoutMs: 10_000, pollIntervalMs: 2500 });
    expect(outcome).toEqual({ changed: true, waited_ms: 7500 });
    expect(h.reads.count).toBe(4);
  });

  it('stops retrying UI_DUMP_FAILED at the deadline and reports changed false', async () => {
    const failure = new DomainError('UI_DUMP_FAILED', 'dump failed');
    const h = harness((t) => (t === 0 ? 'before' : failure));
    const outcome = await h.wait.execute({ device: SERIAL, timeoutMs: 5000, pollIntervalMs: 2500 });
    expect(outcome).toEqual({ changed: false, waited_ms: 5000 });
  });

  it('propagates UI_DUMP_FAILED on the Baseline read', async () => {
    const h = harness(() => new DomainError('UI_DUMP_FAILED', 'dump failed'));
    await expect(h.wait.execute({ device: SERIAL })).rejects.toMatchObject({ code: 'UI_DUMP_FAILED' });
    expect(h.reads.count).toBe(1);
  });

  it.each(['DEVICE_NOT_FOUND', 'COMMAND_TIMEOUT'] as const)('surfaces %s from a poll unchanged', async (code) => {
    const failure = new DomainError(code, 'boom', 'hint');
    const h = harness((t) => (t === 0 ? 'before' : failure));
    await expect(h.wait.execute({ device: SERIAL, timeoutMs: 5000, pollIntervalMs: 2500 })).rejects.toBe(failure);
  });

  it('surfaces DEVICE_NOT_BOOTED for a shut-down device without reading', async () => {
    const h = harness(() => 'x', 'shutdown');
    await expect(h.wait.execute({ device: NAME })).rejects.toMatchObject({ code: 'DEVICE_NOT_BOOTED' });
    expect(h.reads.count).toBe(0);
  });

  it('surfaces DEVICE_NOT_FOUND for an unknown device', async () => {
    const h = harness(() => 'x');
    await expect(h.wait.execute({ device: 'emulator-9999' })).rejects.toMatchObject({ code: 'DEVICE_NOT_FOUND' });
  });

  it('rejects invalid limits before reading', async () => {
    const h = harness(() => 'x');
    await expect(h.wait.execute({ device: SERIAL, timeoutMs: 0 })).rejects.toMatchObject({ code: 'INVALID_ARGUMENT' });
    expect(h.reads.count).toBe(0);
  });

  it('rejects with the abort reason before any read when already aborted', async () => {
    const h = harness(() => 'x');
    const controller = new AbortController();
    const reason = new Error('cancelled');
    controller.abort(reason);
    await expect(h.wait.execute({ device: SERIAL, signal: controller.signal })).rejects.toBe(reason);
    expect(h.reads.count).toBe(0);
  });

  it('stops polling when aborted mid-wait', async () => {
    const controller = new AbortController();
    const reason = new Error('cancelled');
    const h = harness(() => 'same');
    const wait = new WaitForScreenChange(
      [catalog([device('booted')])],
      { read: () => { h.reads.count += 1; if (h.reads.count === 2) controller.abort(reason); return Promise.resolve(treeWith('same')); } },
      { read: () => Promise.resolve(SETTINGS) },
      (ms) => { h.clock.t += ms; return Promise.resolve(); },
      () => h.clock.t,
    );
    await expect(wait.execute({ device: SERIAL, timeoutMs: 25_000, pollIntervalMs: 500, signal: controller.signal })).rejects.toBe(reason);
    expect(h.reads.count).toBe(2);
  });

  describe('Focus Pre-filter', () => {
    it('returns changed at once on a different Foreground App without running the dump', async () => {
      const h = harness(() => 'same', 'booted', (t) => (t >= 2500 ? LAUNCHER : SETTINGS));
      const outcome = await h.wait.execute({ device: SERIAL, timeoutMs: 10_000, pollIntervalMs: 2500 });
      expect(outcome).toEqual({ changed: true, waited_ms: 2500 });
      expect(h.reads.count).toBe(1);
      expect(h.focusReads.count).toBe(2);
    });

    it('reads focus before the Baseline dump', async () => {
      const h = harness(() => 'same', 'booted', (t) => (t >= 2500 ? LAUNCHER : SETTINGS));
      await h.wait.execute({ device: SERIAL, timeoutMs: 10_000, pollIntervalMs: 2500 });
      expect(h.log.slice(0, 2)).toEqual(['focus', 'read']);
    });

    it('runs the dump while focus is unchanged and reports a tree change', async () => {
      const h = harness((t) => (t >= 5000 ? 'after' : 'before'));
      const outcome = await h.wait.execute({ device: SERIAL, timeoutMs: 10_000, pollIntervalMs: 2500 });
      expect(outcome).toEqual({ changed: true, waited_ms: 5000 });
      expect(h.reads.count).toBe(3);
      expect(h.focusReads.count).toBe(3);
    });

    it('times out with changed false when focus and tree stay the same', async () => {
      const h = harness(() => 'same');
      const outcome = await h.wait.execute({ device: SERIAL, timeoutMs: 5000, pollIntervalMs: 2500 });
      expect(outcome).toEqual({ changed: false, waited_ms: 5000 });
      expect(h.reads.count).toBe(3);
      expect(h.focusReads.count).toBe(3);
    });

    it('treats null on both reads as unchanged and falls through to the dump', async () => {
      const h = harness((t) => (t >= 2500 ? 'after' : 'before'), 'booted', () => null);
      const outcome = await h.wait.execute({ device: SERIAL, timeoutMs: 10_000, pollIntervalMs: 2500 });
      expect(outcome).toEqual({ changed: true, waited_ms: 2500 });
      expect(h.reads.count).toBe(2);
    });

    it('counts null to a pair as changed without dumping', async () => {
      const h = harness(() => 'same', 'booted', (t) => (t >= 2500 ? SETTINGS : null));
      const outcome = await h.wait.execute({ device: SERIAL, timeoutMs: 10_000, pollIntervalMs: 2500 });
      expect(outcome).toEqual({ changed: true, waited_ms: 2500 });
      expect(h.reads.count).toBe(1);
    });

    it('counts a pair to null as changed without dumping', async () => {
      const h = harness(() => 'same', 'booted', (t) => (t >= 2500 ? null : SETTINGS));
      const outcome = await h.wait.execute({ device: SERIAL, timeoutMs: 10_000, pollIntervalMs: 2500 });
      expect(outcome).toEqual({ changed: true, waited_ms: 2500 });
      expect(h.reads.count).toBe(1);
    });

    it.each(['COMMAND_FAILED', 'COMMAND_TIMEOUT'] as const)('falls through to the dump when a poll focus read fails with %s', async (code) => {
      const failure = new DomainError(code, 'boom');
      const h = harness((t) => (t >= 2500 ? 'after' : 'before'), 'booted', (t) => (t === 0 ? SETTINGS : failure));
      const outcome = await h.wait.execute({ device: SERIAL, timeoutMs: 10_000, pollIntervalMs: 2500 });
      expect(outcome).toEqual({ changed: true, waited_ms: 2500 });
      expect(h.reads.count).toBe(2);
    });

    it('surfaces DEVICE_NOT_BOOTED from a poll focus read unchanged', async () => {
      const failure = new DomainError('DEVICE_NOT_BOOTED', 'offline');
      const h = harness(() => 'same', 'booted', (t) => (t === 0 ? SETTINGS : failure));
      await expect(h.wait.execute({ device: SERIAL, timeoutMs: 5000, pollIntervalMs: 2500 })).rejects.toBe(failure);
      expect(h.reads.count).toBe(1);
    });

    it('propagates a failure of the Baseline focus read without dumping', async () => {
      const failure = new DomainError('COMMAND_FAILED', 'boom');
      const h = harness(() => 'same', 'booted', () => failure);
      await expect(h.wait.execute({ device: SERIAL })).rejects.toBe(failure);
      expect(h.reads.count).toBe(0);
    });

    it('keeps retrying UI_DUMP_FAILED while focus is null until the deadline', async () => {
      const failure = new DomainError('UI_DUMP_FAILED', 'screen off');
      const h = harness((t) => (t === 0 ? 'before' : failure), 'booted', () => null);
      const outcome = await h.wait.execute({ device: SERIAL, timeoutMs: 5000, pollIntervalMs: 2500 });
      expect(outcome).toEqual({ changed: false, waited_ms: 5000 });
    });
  });
});
