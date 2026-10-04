import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { DomainError } from '../../domain/shared/errors.js';
import { waitTools } from './wait-tools.js';

function setup(execute = vi.fn(() => Promise.resolve({ changed: true, waited_ms: 2_500 }))) {
  const [definition] = waitTools({ waitForScreenChange: { execute } });
  if (!definition) throw new Error('no screen_wait_for_change definition');
  return { definition, execute };
}

describe('screen_wait_for_change', () => {
  it('hands the use case its device, timeout and poll interval, and returns its outcome unchanged', async () => {
    const { definition, execute } = setup();
    const result = await definition.run({ device: 'Pixel_9', timeout_ms: 8_000, poll_interval_ms: 1_000 }, { signal: undefined });
    expect(execute).toHaveBeenCalledWith({ device: 'Pixel_9', timeoutMs: 8_000, pollIntervalMs: 1_000, signal: undefined });
    expect(result).toEqual({ changed: true, waited_ms: 2_500 });
  });

  it('forwards undefined, not a default, when the limits are left out', async () => {
    const { definition, execute } = setup();
    await definition.run({ device: 'Pixel_9' }, { signal: undefined });
    expect(execute).toHaveBeenCalledWith({ device: 'Pixel_9', timeoutMs: undefined, pollIntervalMs: undefined, signal: undefined });
  });

  it('passes the request cancellation signal to the use case', async () => {
    const { definition, execute } = setup();
    const controller = new AbortController();
    await definition.run({ device: 'Pixel_9' }, { signal: controller.signal });
    const [input] = execute.mock.calls[0] as unknown as [{ signal: AbortSignal }];
    expect(input.signal).toBe(controller.signal);
  });

  it('returns a timeout as a normal outcome with changed false', async () => {
    const { definition } = setup(vi.fn(() => Promise.resolve({ changed: false, waited_ms: 10_000 })));
    const result = await definition.run({ device: 'Pixel_9' }, { signal: undefined });
    expect(result).toEqual({ changed: false, waited_ms: 10_000 });
  });

  it.each([
    ['a missing device', {}],
    ['a non-numeric timeout_ms', { device: 'Pixel_9', timeout_ms: '5000' }],
    ['a non-numeric poll_interval_ms', { device: 'Pixel_9', poll_interval_ms: 'fast' }],
  ])('rejects %s through the schema without calling the use case', (_label, input) => {
    const { definition, execute } = setup();
    expect(z.object(definition.inputShape).safeParse(input).success).toBe(false);
    expect(() => definition.run(input, { signal: undefined })).toThrow(z.ZodError);
    expect(execute).not.toHaveBeenCalled();
  });

  it('surfaces a domain error from the use case with its code', async () => {
    const failure = new DomainError('DEVICE_NOT_BOOTED', 'Device is not booted', 'Call device_boot first.');
    const { definition } = setup(vi.fn(() => Promise.reject(failure)));
    const error = (await definition.run({ device: 'Pixel_9' }, { signal: undefined }).then(
      () => undefined,
      (caught: unknown) => caught,
    )) as DomainError;
    expect(error.code).toBe('DEVICE_NOT_BOOTED');
  });
});
