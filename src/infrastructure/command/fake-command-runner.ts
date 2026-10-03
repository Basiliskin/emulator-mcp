import { DomainError } from '../../domain/shared/errors.js';
import { CommandNotFoundError, type CommandOutput, type CommandRunner } from './command-runner.js';
import type { CommandBytesOutput } from './command-runner.js';

export interface RecordedCall {
  readonly command: string;
  readonly args: readonly string[];
  readonly timeoutMs: number;
}

type Scripted = { readonly output: CommandOutput } | { readonly error: Error };

interface Sequence {
  readonly steps: readonly Scripted[];
  next: number;
}

const keyOf = (command: string, args: readonly string[]): string => JSON.stringify([command, args]);

export class FakeCommandRunner implements CommandRunner {
  readonly calls: RecordedCall[] = [];
  private readonly scripted = new Map<string, Scripted | Sequence>();
  private readonly scriptedBytes = new Map<string, CommandBytesOutput>();

  respondWith(command: string, args: readonly string[], output: Partial<CommandOutput>): this {
    this.scripted.set(keyOf(command, args), { output: { exitCode: 0, stdout: '', stderr: '', ...output } });
    return this;
  }

  respondWithSequence(command: string, args: readonly string[], outputs: readonly (Partial<CommandOutput> | Error)[]): this {
    const steps = outputs.map(
      (output): Scripted =>
        output instanceof Error ? { error: output } : { output: { exitCode: 0, stdout: '', stderr: '', ...output } },
    );
    this.scripted.set(keyOf(command, args), { steps, next: 0 });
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
    const entry = this.scripted.get(keyOf(command, args));
    const response = entry !== undefined && 'steps' in entry ? takeNext(entry) : entry;
    if (response === undefined) {
      return Promise.reject(new Error(`Unscripted command: ${command} ${JSON.stringify(args)}`));
    }
    return 'error' in response ? Promise.reject(response.error) : Promise.resolve(response.output);
  }

  respondWithBytes(command: string, args: readonly string[], output: Partial<CommandBytesOutput>): this {
    this.scriptedBytes.set(keyOf(command, args), { exitCode: 0, stdout: new Uint8Array(), stderr: '', ...output });
    return this;
  }

  runBytes(
    command: string,
    args: readonly string[],
    options: { readonly timeoutMs: number },
  ): Promise<CommandBytesOutput> {
    this.calls.push({ command, args, timeoutMs: options.timeoutMs });
    const key = keyOf(command, args);
    const bytes = this.scriptedBytes.get(key);
    if (bytes !== undefined) return Promise.resolve({ ...bytes, stdout: new Uint8Array(bytes.stdout) });
    const failure = this.scripted.get(key);
    if (failure !== undefined && 'error' in failure) return Promise.reject(failure.error);
    return Promise.reject(new Error(`Unscripted command: ${command} ${JSON.stringify(args)}`));
  }
}

function takeNext(sequence: Sequence): Scripted | undefined {
  const step = sequence.steps[Math.min(sequence.next, sequence.steps.length - 1)];
  sequence.next += 1;
  return step;
}
