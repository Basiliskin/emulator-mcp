import { spawn } from 'node:child_process';
import { DomainError } from '../../domain/shared/errors.js';
import { CommandNotFoundError, type CommandOutput, type CommandRunner } from './command-runner.js';
import type { CommandBytesOutput } from './command-runner.js';

export class NodeCommandRunner implements CommandRunner {
  run(command: string, args: readonly string[], options: { readonly timeoutMs: number }): Promise<CommandOutput> {
    return new Promise((resolve, reject) => {
      const child = spawn(command, [...args], { shell: false, stdio: ['ignore', 'pipe', 'pipe'] });
      const stdout: Buffer[] = [];
      const stderr: Buffer[] = [];
      let settled = false;

      const settle = (finish: () => void): void => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        finish();
      };

      const timer = setTimeout(() => {
        child.kill('SIGKILL');
        settle(() =>
          reject(new DomainError('COMMAND_TIMEOUT', `${command} did not finish within ${options.timeoutMs} ms`)),
        );
      }, options.timeoutMs);

      child.stdout.on('data', (chunk: Buffer) => stdout.push(chunk));
      child.stderr.on('data', (chunk: Buffer) => stderr.push(chunk));
      child.on('error', (error: NodeJS.ErrnoException) => {
        settle(() => reject(error.code === 'ENOENT' ? new CommandNotFoundError(command) : error));
      });
      child.on('close', (code) => {
        settle(() =>
          resolve({
            exitCode: code ?? -1,
            stdout: Buffer.concat(stdout).toString('utf8'),
            stderr: Buffer.concat(stderr).toString('utf8'),
          }),
        );
      });
    });
  }

  runBytes(
    command: string,
    args: readonly string[],
    options: { readonly timeoutMs: number },
  ): Promise<CommandBytesOutput> {
    return new Promise((resolve, reject) => {
      const child = spawn(command, [...args], { shell: false, stdio: ['ignore', 'pipe', 'pipe'] });
      const stdout: Buffer[] = [];
      const stderr: Buffer[] = [];
      let settled = false;

      const settle = (finish: () => void): void => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        finish();
      };

      const timer = setTimeout(() => {
        child.kill('SIGKILL');
        settle(() =>
          reject(new DomainError('COMMAND_TIMEOUT', `${command} did not finish within ${options.timeoutMs} ms`)),
        );
      }, options.timeoutMs);

      child.stdout.on('data', (chunk: Buffer) => stdout.push(chunk));
      child.stderr.on('data', (chunk: Buffer) => stderr.push(chunk));
      child.on('error', (error: NodeJS.ErrnoException) => {
        settle(() => reject(error.code === 'ENOENT' ? new CommandNotFoundError(command) : error));
      });
      child.on('close', (code) => {
        settle(() =>
          resolve({
            exitCode: code ?? -1,
            stdout: new Uint8Array(Buffer.concat(stdout)),
            stderr: Buffer.concat(stderr).toString('utf8'),
          }),
        );
      });
    });
  }
}
