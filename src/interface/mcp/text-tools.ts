import { z } from 'zod';
import type { TypeText } from '../../application/type-text.js';
import { TYPED_TEXT_MAX_LENGTH, TYPED_TEXT_RULE } from '../../domain/input/typed-text.js';
import { defineTool, type ToolDefinition } from './tool-definition.js';

const UI_TYPE_DESCRIPTION =
  'Types text into the field that is already focused on a booted Android device; it does not focus, clear or ' +
  'verify a field, so the text is appended to whatever the field holds. `device` is the AVD name or adb serial; ' +
  `\`text\` is ${TYPED_TEXT_RULE} (at most ${TYPED_TEXT_MAX_LENGTH} characters). Any other text is rejected before ` +
  'anything is sent. Returns `{ text }`. Success means the device accepted the command, not that the text ' +
  'appeared: with nothing focused the command is accepted and nothing is typed. Errors: INVALID_ARGUMENT ' +
  '(rejected text, whose hint names the rule), DEVICE_NOT_FOUND, COMMAND_FAILED, COMMAND_TIMEOUT, ADB_NOT_FOUND, ' +
  'and DEVICE_NOT_BOOTED on a shut-down or still-booting device — call device_boot, then retry.';

export interface TextToolUseCases {
  readonly typeText: Pick<TypeText, 'execute'>;
}

export function textTools(useCases: TextToolUseCases): ToolDefinition[] {
  return [
    defineTool({
      name: 'ui_type',
      description: UI_TYPE_DESCRIPTION,
      inputShape: { device: z.string(), text: z.string() },
      run: (input) => useCases.typeText.execute({ device: input.device, text: input.text }),
    }),
  ];
}
