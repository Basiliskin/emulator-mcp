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

  it('can script an error as one step of a sequence', async () => {
    const runner = new FakeCommandRunner().respondWithSequence('adb', ['p'], [new DomainError('COMMAND_TIMEOUT', 't'), { stdout: '1' }]);
    await expect(runner.run('adb', ['p'], { timeoutMs: 1 })).rejects.toMatchObject({ code: 'COMMAND_TIMEOUT' });
    expect((await runner.run('adb', ['p'], { timeoutMs: 1 })).stdout).toBe('1');
  });

  it('returns each sequenced output in turn and repeats the last', async () => {
    const runner = new FakeCommandRunner().respondWithSequence('adb', ['p'], [
      { exitCode: 1, stderr: 'offline' },
      { stdout: '\n' },
      { stdout: '1\n' },
    ]);
    const outputs = [];
    for (let i = 0; i < 4; i++) outputs.push(await runner.run('adb', ['p'], { timeoutMs: 1 }));
    expect(outputs.map((o) => [o.exitCode, o.stdout])).toEqual([
      [1, ''],
      [0, '\n'],
      [0, '1\n'],
      [0, '1\n'],
    ]);
    expect(runner.calls).toHaveLength(4);
  });
});

describe('FakeCommandRunner.runBytes', () => {
  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0xff]);

  it('returns scripted bytes with defaults and records the call', async () => {
    const runner = new FakeCommandRunner().respondWithBytes('adb', ['exec-out'], { stdout: png });
    await expect(runner.runBytes('adb', ['exec-out'], { timeoutMs: 9 })).resolves.toEqual({
      exitCode: 0,
      stdout: png,
      stderr: '',
    });
    expect(runner.calls).toEqual([{ command: 'adb', args: ['exec-out'], timeoutMs: 9 }]);
  });

  it('hands back a copy so a caller cannot change the script', async () => {
    const runner = new FakeCommandRunner().respondWithBytes('adb', ['x'], { stdout: png });
    const first = await runner.runBytes('adb', ['x'], { timeoutMs: 1 });
    first.stdout[0] = 0;
    expect((await runner.runBytes('adb', ['x'], { timeoutMs: 1 })).stdout[0]).toBe(0x89);
  });

  it('rejects an unscripted call and still records it', async () => {
    const runner = new FakeCommandRunner();
    await expect(runner.runBytes('adb', ['nope'], { timeoutMs: 1 })).rejects.toThrow('Unscripted command:');
    expect(runner.calls).toHaveLength(1);
  });

  it('is not answered by a text script for the same command', async () => {
    const runner = new FakeCommandRunner().respondWith('adb', ['x'], { stdout: 'text' });
    await expect(runner.runBytes('adb', ['x'], { timeoutMs: 1 })).rejects.toThrow('Unscripted command:');
  });

  it('honours failNotFound and failTimeout', async () => {
    const runner = new FakeCommandRunner().failNotFound('a', []).failTimeout('b', []);
    await expect(runner.runBytes('a', [], { timeoutMs: 1 })).rejects.toBeInstanceOf(CommandNotFoundError);
    await expect(runner.runBytes('b', [], { timeoutMs: 1 })).rejects.toMatchObject({ code: 'COMMAND_TIMEOUT' });
  });
});
