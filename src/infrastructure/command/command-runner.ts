export interface CommandOutput {
  readonly exitCode: number;
  readonly stdout: string;
  readonly stderr: string;
}

export class CommandNotFoundError extends Error {
  readonly command: string;

  constructor(command: string) {
    super(`Executable not found: ${command}`);
    this.name = 'CommandNotFoundError';
    this.command = command;
  }
}

export interface CommandBytesOutput {
  readonly exitCode: number;
  readonly stdout: Uint8Array;
  readonly stderr: string;
}

/**
 * The only way to start an external program. There is no shell-string overload and the timeout is mandatory.
 *
 * Implementations must reject with CommandNotFoundError when the executable does not exist and with
 * DomainError(COMMAND_TIMEOUT) when timeoutMs is exceeded. A non-zero exit code is not a rejection:
 * it is returned for the caller to interpret.
 */
export interface CommandRunner {
  run(command: string, args: readonly string[], options: { readonly timeoutMs: number }): Promise<CommandOutput>;
  /** Same rules as run, but stdout comes back as the child wrote it, byte for byte. */
  runBytes(
    command: string,
    args: readonly string[],
    options: { readonly timeoutMs: number },
  ): Promise<CommandBytesOutput>;
}
