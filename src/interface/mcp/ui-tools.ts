import { z } from 'zod';
import type { PressKey } from '../../application/press-key.js';
import { KEY_NAMES } from '../../domain/input/key.js';
import { defineTool, type ToolDefinition } from './tool-definition.js';

const UI_PRESS_KEY_DESCRIPTION =
  'Presses a hardware or navigation key on a booted Android device. `device` is the AVD name or adb serial; an iPhone accepts only home, volume_up and volume_down (via Appium); any other key is refused there with UNSUPPORTED_ON_PHYSICAL_DEVICE, and a failed press is INPUT_FAILED or APPIUM_UNAVAILABLE. ' +
  `\`key\` is one of: ${KEY_NAMES.join(', ')}. Returns \`{ key }\`. Success means the device accepted the key ` +
  'press, not that the press had a visible effect. An unknown key is the error INVALID_ARGUMENT, whose hint ' +
  'lists the valid keys. The device must be Booted first: on a shut-down or still-booting device the error is ' +
  'DEVICE_NOT_BOOTED — call device_boot, then retry.';

export interface UiToolUseCases {
  readonly pressKey: Pick<PressKey, 'execute'>;
}

export function uiTools(useCases: UiToolUseCases): ToolDefinition[] {
  return [
    defineTool({
      name: 'ui_press_key',
      description: UI_PRESS_KEY_DESCRIPTION,
      inputShape: { device: z.string(), key: z.string() },
      run: (input) => useCases.pressKey.execute({ device: input.device, key: input.key }),
    }),
  ];
}
