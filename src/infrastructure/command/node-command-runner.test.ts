import { describe, expect, it } from 'vitest';
import { CommandNotFoundError } from './command-runner.js';
import { NodeCommandRunner } from './node-command-runner.js';

const node = process.execPath;
const runner = new NodeCommandRunner();

const isAlive = (pid: number): boolean => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};

describe('NodeCommandRunner', () => {
  it('captures stdout, stderr and the exit code', async () => {
    const script = 'process.stdout.write("out"); process.stderr.write("err"); process.exit(3)';
    await expect(runner.run(node, ['-e', script], { timeoutMs: 10_000 })).resolves.toEqual({
      exitCode: 3,
      stdout: 'out',
      stderr: 'err',
    });
  });

  it('returns a non-zero exit code instead of rejecting', async () => {
    const output = await runner.run(node, ['-e', 'process.exit(1)'], { timeoutMs: 10_000 });
    expect(output.exitCode).toBe(1);
  });

  it('passes shell metacharacters through as one verbatim argument', async () => {
    const hostile = '; echo injected $(whoami)';
    const script = 'process.stdout.write(JSON.stringify(process.argv.slice(1)))';
    const output = await runner.run(node, ['-e', script, hostile], { timeoutMs: 10_000 });
    expect(JSON.parse(output.stdout)).toEqual([hostile]);
  });

  it('kills the child and rejects with COMMAND_TIMEOUT when the timeout is exceeded', async () => {
    const error = await runner.run(node, ['-e', 'setTimeout(() => {}, 60000)'], { timeoutMs: 300 }).catch((e: unknown) => e);
    expect(error).toMatchObject({ code: 'COMMAND_TIMEOUT' });
    expect((error as Error).message).toContain('300');
  });

  it('leaves no child process behind after a timeout', async () => {
    const pidFile = `${process.env['TMPDIR'] ?? '/tmp'}/cmd-runner-${process.pid}-${Date.now()}.pid`;
    const script = `require("fs").writeFileSync(${JSON.stringify(pidFile)}, String(process.pid)); setTimeout(() => {}, 60000)`;
    await expect(runner.run(node, ['-e', script], { timeoutMs: 500 })).rejects.toMatchObject({
      code: 'COMMAND_TIMEOUT',
    });
    const { readFileSync, rmSync } = await import('node:fs');
    const pid = Number(readFileSync(pidFile, 'utf8'));
    rmSync(pidFile);
    await new Promise((done) => setTimeout(done, 100));
    expect(isAlive(pid)).toBe(false);
  });

  it('rejects with CommandNotFoundError for a missing executable', async () => {
    const error = await runner.run('definitely-not-a-real-binary-xyz', [], { timeoutMs: 5000 }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(CommandNotFoundError);
    expect((error as CommandNotFoundError).command).toBe('definitely-not-a-real-binary-xyz');
  });
});

describe('NodeCommandRunner.runBytes', () => {
  it('returns stdout byte for byte, including bytes that are not valid UTF-8', async () => {
    const script = 'process.stdout.write(Buffer.from([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a,0xff,0xfe,0x00,0x80]))';
    const output = await runner.runBytes(node, ['-e', script], { timeoutMs: 10_000 });
    expect(Array.from(output.stdout)).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0xff, 0xfe, 0x00, 0x80]);
    expect(output.exitCode).toBe(0);
  });

  it('keeps a large multi-chunk output intact', async () => {
    const script = 'process.stdout.write(Buffer.alloc(300000, 0xff))';
    const output = await runner.runBytes(node, ['-e', script], { timeoutMs: 10_000 });
    expect(output.stdout.length).toBe(300_000);
    expect(output.stdout.every((byte) => byte === 0xff)).toBe(true);
  });

  it('reports a non-zero exit code and stderr as text', async () => {
    const script = 'process.stderr.write("err"); process.exit(4)';
    const output = await runner.runBytes(node, ['-e', script], { timeoutMs: 10_000 });
    expect(output.exitCode).toBe(4);
    expect(output.stderr).toBe('err');
    expect(output.stdout.length).toBe(0);
  });

  it('kills the child and rejects with COMMAND_TIMEOUT when the timeout is exceeded', async () => {
    const started = Date.now();
    const error = await runner.runBytes(node, ['-e', 'setTimeout(() => {}, 60000)'], { timeoutMs: 300 }).catch((e: unknown) => e);
    expect(error).toMatchObject({ code: 'COMMAND_TIMEOUT' });
    expect((error as Error).message).toContain('300');
    expect(Date.now() - started).toBeLessThan(5000);
  });

  it('rejects with CommandNotFoundError for a missing executable', async () => {
    const error = await runner
      .runBytes('definitely-not-a-real-binary-xyz', [], { timeoutMs: 5000 })
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(CommandNotFoundError);
  });
});
