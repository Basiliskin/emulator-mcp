import { z } from 'zod';
import type { WaitForScreenChange } from '../../application/wait-for-screen-change.js';
import { POLL_INTERVAL_MS_RULE, TIMEOUT_MS_RULE } from '../../domain/screen/screen-signal.js';
import { defineTool, type ToolDefinition } from './tool-definition.js';

const SCREEN_WAIT_FOR_CHANGE_DESCRIPTION =
  'Waits until the screen of a booted Android device changes. `device` is the AVD name or adb serial. It reads the ' +
  'screen when the call starts, then re-reads it until the screen differs from that first read or the timeout passes. ' +
  `\`timeout_ms\` is optional: ${TIMEOUT_MS_RULE}. \`poll_interval_ms\` is optional: ${POLL_INTERVAL_MS_RULE}. ` +
  'Returns `{ changed, waited_ms }`. A timeout is a normal result with `changed` false, not an error. ' +
  'Limits: the wait can overshoot its deadline by one screen read, and a change that happened before the call started ' +
  '(for example when open_url returned after the app had already drawn) is missed, so call this before the action that ' +
  'changes the screen, or check with ui_dump afterwards. A cancelled request stops polling, but an adb command already ' +
  'running is not killed. Android only. Errors: INVALID_ARGUMENT, DEVICE_NOT_FOUND, DEVICE_NOT_BOOTED (call device_boot, ' +
  'then retry), UI_DUMP_FAILED (only when the first read fails), COMMAND_TIMEOUT, COMMAND_FAILED.';

export interface WaitToolUseCases {
  readonly waitForScreenChange: Pick<WaitForScreenChange, 'execute'>;
}

export function waitTools(useCases: WaitToolUseCases): ToolDefinition[] {
  return [
    defineTool({
      name: 'screen_wait_for_change',
      description: SCREEN_WAIT_FOR_CHANGE_DESCRIPTION,
      inputShape: { device: z.string(), timeout_ms: z.number().optional(), poll_interval_ms: z.number().optional() },
      run: (input, context) =>
        useCases.waitForScreenChange.execute({
          device: input.device,
          timeoutMs: input.timeout_ms,
          pollIntervalMs: input.poll_interval_ms,
          signal: context.signal,
        }),
    }),
  ];
}
