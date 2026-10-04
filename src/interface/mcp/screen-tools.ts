import { z } from 'zod';
import type { TakeScreenshot } from '../../application/take-screenshot.js';
import { defineTool, ToolOutputWithPng, type ToolDefinition } from './tool-definition.js';

const SCREEN_SCREENSHOT_DESCRIPTION =
  "Saves a PNG image of a booted Android device's screen to a file on the computer running the server and also " +
  'returns the same full-size image inline, as a second content block (image/png) after the JSON; it is not ' +
  'downscaled. `device` is the AVD name or adb serial. The JSON is `{ screenshot: { path, sizeBytes } }`, where ' +
  '`path` is under the system temp folder in `emulator-mcp/screenshots`; the server chooses the file name and ' +
  'never overwrites an existing file. The image shows whatever is on the screen, so it leaves the protected ' +
  'screenshots folder and enters the conversation. A secure or black screen still returns a valid image. Errors: INVALID_ARGUMENT, DEVICE_NOT_FOUND, ' +
  'SCREENSHOT_FAILED (retry), COMMAND_FAILED (including a failed file write or an unsafe folder, see the hint), ' +
  'COMMAND_TIMEOUT, ADB_NOT_FOUND, and DEVICE_NOT_BOOTED on a shut-down or still-booting device — call ' +
  'device_boot, then retry.';

export interface ScreenToolUseCases {
  readonly takeScreenshot: Pick<TakeScreenshot, 'execute'>;
}

export function screenTools(useCases: ScreenToolUseCases): ToolDefinition[] {
  return [
    defineTool({
      name: 'screen_screenshot',
      description: SCREEN_SCREENSHOT_DESCRIPTION,
      inputShape: { device: z.string() },
      run: async (input) => {
        const { screenshot, png } = await useCases.takeScreenshot.execute({ device: input.device });
        return new ToolOutputWithPng({ screenshot }, png);
      },
    }),
  ];
}
