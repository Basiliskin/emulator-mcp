// Each tool adds the ErrorCodes it first emits, taking names from docs/emulator_mcp.md section 25.
export type ErrorCode =
  | 'ADB_NOT_FOUND'
  | 'COMMAND_TIMEOUT'
  | 'COMMAND_FAILED'
  | 'INVALID_ARGUMENT'
  | 'DEVICE_NOT_FOUND'
  | 'DEVICE_NOT_BOOTED'
  | 'APP_NOT_INSTALLED';

export class DomainError extends Error {
  readonly code: ErrorCode;
  readonly hint?: string;

  constructor(code: ErrorCode, message: string, hint?: string) {
    super(message);
    this.name = 'DomainError';
    this.code = code;
    if (hint !== undefined) this.hint = hint;
  }
}
