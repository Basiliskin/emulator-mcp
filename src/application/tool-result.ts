import { DomainError, type ErrorCode } from '../domain/shared/errors.js';

export type ToolFailure = {
  readonly ok: false;
  readonly error: { readonly code: ErrorCode; readonly message: string; readonly hint?: string };
};

export type ToolSuccess<T extends object> = { readonly ok: true } & T;

export type ToolResult<T extends object = Record<never, never>> = ToolSuccess<T> | ToolFailure;

export function ok<T extends object>(data: T): ToolSuccess<T> {
  return { ok: true, ...data };
}

export function fail(code: ErrorCode, message: string, hint?: string): ToolFailure {
  return { ok: false, error: hint === undefined ? { code, message } : { code, message, hint } };
}

export function toFailure(thrown: unknown): ToolFailure {
  if (thrown instanceof DomainError) return fail(thrown.code, thrown.message, thrown.hint);
  const message = thrown instanceof Error ? thrown.message : String(thrown);
  return fail('COMMAND_FAILED', message === '' ? 'Unexpected error' : message);
}

export async function runTool<T extends object>(behaviour: () => Promise<T>): Promise<ToolResult<T>> {
  try {
    return ok(await behaviour());
  } catch (thrown) {
    return toFailure(thrown);
  }
}
