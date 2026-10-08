import { z } from 'zod';
import { MAX_WIDTH_RULE } from '../../domain/screen/max-width.js';
import type { TakeScreenshot } from '../../application/take-screenshot.js';
import { defineTool, ToolOutputWithPng, type ToolDefinition } from './tool-definition.js';

const SCREEN_SCREENSHOT_DESCRIPTION =
  "Saves a PNG image of a booted Android device's screen or a connected Physical iPhone's screen to a file on the computer running the server and also " +
  'returns an image inline, as a second content block (image/png) after the JSON. The saved file is always ' +
  'full-size. The inline image is full-size too unless `max_width` is given; with `max_width` it is narrowed to ' +
  `that width with the aspect ratio kept and is never enlarged. \`max_width\` is optional: ${MAX_WIDTH_RULE}. ` +
  '`device` is the AVD name or adb serial. The JSON is `{ screenshot: { path, sizeBytes, shownSize: { width, ' +
  'height }, screenSize: { width, height } } }`, where `path` and `sizeBytes` describe the saved full-size file ' +
  '(under the system temp folder in `emulator-mcp/screenshots`; the server chooses the file name and never ' +
  'overwrites an existing file), `shownSize` is the pixel size of the inline image you receive and `screenSize` is ' +
  'the real pixel size of the device screen. The image shows whatever is on the screen, so it leaves the ' +
  'protected screenshots folder and enters the conversation. A secure or black screen still returns a valid ' +
  'image. Errors: INVALID_ARGUMENT (including a bad max_width), DEVICE_NOT_FOUND, SCREENSHOT_FAILED (retry; it ' +
  'may mean the image could not be narrowed — the full-size file is still saved in the screenshots folder, so ' +
  'call again without max_width), COMMAND_FAILED (including a failed file write or an unsafe folder, see the ' +
  'hint), COMMAND_TIMEOUT, ADB_NOT_FOUND, and DEVICE_NOT_BOOTED on a shut-down or still-booting device — call ' +
  'device_boot, then retry. A Physical iPhone works only while Appium is running and APPIUM_URL, ' +
  'APPIUM_XCODE_ORG_ID and APPIUM_WDA_BUNDLE_ID are set (see docs/physical-iphone-setup.md); otherwise the ' +
  'error is APPIUM_UNAVAILABLE. A locked iPhone gives SCREENSHOT_FAILED — unlock it and retry. iPhone images ' +
  'are in pixels, which are larger than the point coordinates a later tap on that phone will use (an iPhone 13 Pro ' +
  'gives 960 pixels across for 390 points), so divide by the ratio of `screenSize` to the phone\'s point size.';

export interface ScreenToolUseCases {
  readonly takeScreenshot: Pick<TakeScreenshot, 'execute'>;
}

export function screenTools(useCases: ScreenToolUseCases): ToolDefinition[] {
  return [
    defineTool({
      name: 'screen_screenshot',
      description: SCREEN_SCREENSHOT_DESCRIPTION,
      inputShape: { device: z.string(), max_width: z.number().optional() },
      run: async (input) => {
        const { screenshot, png } = await useCases.takeScreenshot.execute({ device: input.device, maxWidth: input.max_width });
        return new ToolOutputWithPng({ screenshot }, png);
      },
    }),
  ];
}
