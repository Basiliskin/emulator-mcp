import { z } from 'zod';
import type { TypeText } from '../../application/type-text.js';
import { PHONE_TEXT_MAX_LENGTH, PHONE_TEXT_RULE } from '../../domain/input/phone-text.js';
import { TYPED_TEXT_MAX_LENGTH, TYPED_TEXT_RULE } from '../../domain/input/typed-text.js';
import { defineTool, type ToolDefinition } from './tool-definition.js';

const UI_TYPE_DESCRIPTION =
  'Types text into the field that is already focused on a booted Android device or an iPhone; it does not focus, clear or ' +
  'verify a field, so the text is added to whatever the field holds (on an iPhone at the cursor, which a tap places). `device` is the AVD name, adb serial or iPhone UDID. ' +
  `On Android \`text\` is ${TYPED_TEXT_RULE} (at most ${TYPED_TEXT_MAX_LENGTH} characters). ` +
  `On an iPhone \`text\` is ${PHONE_TEXT_RULE} (at most ${PHONE_TEXT_MAX_LENGTH}), so accented and CJK text works. ` +
  'Any other text is rejected before anything is sent. Returns `{ text }`. Success means the device accepted the command, not that the text ' +
  'appeared: on Android with nothing focused the command is accepted and nothing is typed. Errors: INVALID_ARGUMENT ' +
  '(rejected text, whose hint names the rule), DEVICE_NOT_FOUND, COMMAND_FAILED, COMMAND_TIMEOUT, ADB_NOT_FOUND, ' +
  'INPUT_FAILED and APPIUM_UNAVAILABLE (iPhone: nothing focused, or Appium not reachable), ' +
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
