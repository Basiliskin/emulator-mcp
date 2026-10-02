import { describe, expect, it } from 'vitest';
import { DomainError } from '../domain/shared/errors.js';
import { fail, ok, runTool, toFailure } from './tool-result.js';

describe('ok / fail', () => {
  it('spreads data at the top level', () => {
    expect(ok({ devices: [] })).toEqual({ ok: true, devices: [] });
  });

  it('omits hint when none is given', () => {
    const result = fail('COMMAND_FAILED', 'boom');
    expect(JSON.parse(JSON.stringify(result))).toEqual({
      ok: false,
      error: { code: 'COMMAND_FAILED', message: 'boom' },
    });
    expect('hint' in result.error).toBe(false);
  });

  it('keeps hint when given', () => {
    expect(fail('ADB_NOT_FOUND', 'no adb', 'install it')).toEqual({
      ok: false,
      error: { code: 'ADB_NOT_FOUND', message: 'no adb', hint: 'install it' },
    });
  });
});

describe('toFailure', () => {
  it('keeps code, message and hint of a DomainError', () => {
    expect(toFailure(new DomainError('ADB_NOT_FOUND', 'no adb', 'install it'))).toEqual({
      ok: false,
      error: { code: 'ADB_NOT_FOUND', message: 'no adb', hint: 'install it' },
    });
  });

  it('omits hint for a DomainError without one', () => {
    expect('hint' in toFailure(new DomainError('COMMAND_TIMEOUT', 'slow')).error).toBe(false);
  });

  it('maps a plain Error to COMMAND_FAILED without a stack', () => {
    const serialized = JSON.stringify(toFailure(new Error('kaput')));
    expect(JSON.parse(serialized)).toEqual({ ok: false, error: { code: 'COMMAND_FAILED', message: 'kaput' } });
    expect(serialized).not.toMatch(/\bat \S+|\.ts:\d+|\/Users\//);
  });

  it.each([['a string', 'oops', 'oops'], ['undefined', undefined, 'undefined'], ['empty string', '', 'Unexpected error']])(
    'maps a thrown %s to COMMAND_FAILED',
    (_label, thrown, message) => {
      expect(toFailure(thrown)).toEqual({ ok: false, error: { code: 'COMMAND_FAILED', message } });
    },
  );
});

describe('runTool', () => {
  it('turns returned data into a success', async () => {
    expect(await runTool(() => Promise.resolve({ devices: [] }))).toEqual({ ok: true, devices: [] });
  });

  it('keeps code and hint of a thrown DomainError', async () => {
    const result = await runTool(() => Promise.reject(new DomainError('ADB_NOT_FOUND', 'no adb', 'install it')));
    expect(result).toEqual({ ok: false, error: { code: 'ADB_NOT_FOUND', message: 'no adb', hint: 'install it' } });
  });

  it('maps an unexpected Error to COMMAND_FAILED without a stack', async () => {
    const serialized = JSON.stringify(await runTool(() => Promise.reject(new Error('kaput'))));
    expect(JSON.parse(serialized)).toEqual({ ok: false, error: { code: 'COMMAND_FAILED', message: 'kaput' } });
    expect(serialized).not.toMatch(/\bat \S+|\.ts:\d+|\/Users\//);
  });

  it('maps a synchronous throw inside the behaviour', async () => {
    const result = await runTool(() => {
      throw new Error('sync');
    });
    expect(result).toEqual({ ok: false, error: { code: 'COMMAND_FAILED', message: 'sync' } });
  });
});
