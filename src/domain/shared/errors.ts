// Each tool adds the ErrorCodes it first emits. Names come from docs/emulator_mcp.md section 25 where it has one;
// INVALID_ARGUMENT, COMMAND_FAILED, APP_INSTALL_FAILED, ELEMENT_NOT_UNIQUE and URL_NOT_HANDLED are not in it and follow its naming style.
export type ErrorCode =
  | 'ADB_NOT_FOUND'
  | 'COMMAND_TIMEOUT'
  | 'COMMAND_FAILED'
  | 'INVALID_ARGUMENT'
  | 'DEVICE_NOT_FOUND'
  | 'DEVICE_NOT_BOOTED'
  | 'DEVICE_UNREACHABLE'
  | 'DEVICE_NOT_MANAGED'
  | 'UNSUPPORTED_ON_PHYSICAL_DEVICE'
  | 'APP_NOT_INSTALLED'
  | 'APP_INSTALL_FAILED'
  | 'APP_CONTROL_FAILED'
  | 'SCREENSHOT_FAILED'
  | 'APPIUM_UNAVAILABLE'
  | 'UI_DUMP_FAILED'
  | 'GESTURE_FAILED'
  | 'INPUT_FAILED'
  | 'ELEMENT_NOT_FOUND'
  | 'ELEMENT_NOT_UNIQUE'
  | 'URL_NOT_HANDLED'
  | 'SECRET_NOT_SET'
  | 'WRONG_FOREGROUND_APP'
  | 'FIELD_NOT_READY';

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
