import { z } from 'zod';
import type { GetScreenInfo } from '../../application/get-screen-info.js';
import { defineTool, type ToolDefinition } from './tool-definition.js';

const SCREEN_INFO_DESCRIPTION =
  'Tells which app is in the foreground of a booted Android device or a connected iPhone and returns the identity of the current screen. ' +
  '`device` is the AVD name, adb serial or the iPhone UDID. Returns `{ package, activity, screen_signal }`: `package` and `activity` ' +
  'name the window that has focus, and `screen_signal` is the digest of the ui_dump elements, the same value ' +
  'screen_wait_for_change compares, so two equal values mean the screen did not change. `package` and `activity` ' +
  'are both null, as a normal result and not an error, when no app window has focus (lock screen, notification ' +
  'shade, screen off, transition). The app and the screen are read one after the other, so a screen change between ' +
  'the two reads can make them disagree. On an iPhone `package` is the app bundle id, `activity` is always null, and ' +
  'the status bar (clock, battery) is ignored in `screen_signal`. Errors: DEVICE_NOT_FOUND, DEVICE_NOT_BOOTED (call ' +
  'device_boot, then retry), UI_DUMP_FAILED, COMMAND_TIMEOUT, COMMAND_FAILED, APPIUM_UNAVAILABLE.';

export interface ScreenInfoToolUseCases {
  readonly getScreenInfo: Pick<GetScreenInfo, 'execute'>;
}

export function screenInfoTools(useCases: ScreenInfoToolUseCases): ToolDefinition[] {
  return [
    defineTool({
      name: 'screen_info',
      description: SCREEN_INFO_DESCRIPTION,
      inputShape: { device: z.string() },
      run: (input) => useCases.getScreenInfo.execute({ device: input.device }),
    }),
  ];
}
