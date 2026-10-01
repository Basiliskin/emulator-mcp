import { DomainError } from '../../domain/shared/errors.js';
import { CommandNotFoundError, type CommandOutput, type CommandRunner } from './command-runner.js';

export interface RecordedCall {
  readonly command: string;
  readonly args: readonly string[];
  readonly timeoutMs: number;
}

type Scripted = { readonly output: CommandOutput } | { readonly error: Error };

const keyOf = (command: string, args: readonly string[]): string => JSON.stringify([command, args]);

export class FakeCommandRunner implements CommandRunner {
  readonly calls: RecordedCall[] = [];
  private readonly scripted = new Map<string, Scripted>();

  respondWith(command: string, args: readonly string[], output: Partial<CommandOutput>): this {
    this.scripted.set(keyOf(command, args), { output: { exitCode: 0, stdout: '', stderr: '', ...output } });
    return this;
  }

  failNotFound(command: string, args: readonly string[]): this {
    this.scripted.set(keyOf(command, args), { error: new CommandNotFoundError(command) });
    return this;
  }

  failTimeout(command: string, args: readonly string[]): this {
    this.scripted.set(keyOf(command, args), {
      error: new DomainError('COMMAND_TIMEOUT', `${command} timed out`),
    });
    return this;
  }

  run(command: string, args: readonly string[], options: { readonly timeoutMs: number }): Promise<CommandOutput> {
    this.calls.push({ command, args, timeoutMs: options.timeoutMs });
    const response = this.scripted.get(keyOf(command, args));
    if (response === undefined) {
      return Promise.reject(new Error(`Unscripted command: ${command} ${JSON.stringify(args)}`));
    }
    return 'error' in response ? Promise.reject(response.error) : Promise.resolve(response.output);
  }
}
