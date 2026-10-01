import { describe, expect, it } from 'vitest';
import { DomainError } from '../../domain/shared/errors.js';
import { CommandNotFoundError } from './command-runner.js';
import { FakeCommandRunner } from './fake-command-runner.js';

describe('FakeCommandRunner', () => {
  it('returns scripted output with defaults for omitted fields', async () => {
    const runner = new FakeCommandRunner().respondWith('adb', ['devices'], { stdout: 'List of devices attached\n' });
    await expect(runner.run('adb', ['devices'], { timeoutMs: 1000 })).resolves.toEqual({
      exitCode: 0,
      stdout: 'List of devices attached\n',
      stderr: '',
    });
  });

  it('records every call with its arguments and timeout', async () => {
    const runner = new FakeCommandRunner().respondWith('adb', ['devices'], {});
    await runner.run('adb', ['devices'], { timeoutMs: 5000 });
    await runner.run('adb', ['devices'], { timeoutMs: 7000 });
    expect(runner.calls).toEqual([
      { command: 'adb', args: ['devices'], timeoutMs: 5000 },
      { command: 'adb', args: ['devices'], timeoutMs: 7000 },
    ]);
  });

  it('distinguishes calls by arguments', async () => {
    const runner = new FakeCommandRunner()
      .respondWith('adb', ['a'], { stdout: 'A' })
      .respondWith('adb', ['b'], { stdout: 'B' });
    expect((await runner.run('adb', ['b'], { timeoutMs: 1 })).stdout).toBe('B');
  });

  it('throws on an unscripted call and still records it', async () => {
    const runner = new FakeCommandRunner();
    await expect(runner.run('adb', ['nope'], { timeoutMs: 1 })).rejects.toThrow('Unscripted command');
    expect(runner.calls).toHaveLength(1);
  });

  it('can be scripted to reject as not found', async () => {
    const runner = new FakeCommandRunner().failNotFound('adb', []);
    await expect(runner.run('adb', [], { timeoutMs: 1 })).rejects.toBeInstanceOf(CommandNotFoundError);
  });

  it('can be scripted to reject with COMMAND_TIMEOUT', async () => {
    const runner = new FakeCommandRunner().failTimeout('adb', []);
    await expect(runner.run('adb', [], { timeoutMs: 1 })).rejects.toMatchObject({
      constructor: DomainError,
      code: 'COMMAND_TIMEOUT',
    });
  });
});
