import { z } from 'zod';
import type { SwipeScreen } from '../../application/swipe-screen.js';
import type { TapScreen } from '../../application/tap-screen.js';
import { IMAGE_POINT_RULE } from '../../domain/input/screen-point.js';
import { SWIPE_DURATION_RULE } from '../../domain/input/swipe-duration.js';
import { defineTool, type ToolDefinition } from './tool-definition.js';

const SIZE_ARGUMENTS =
  '`image_width` and `image_height` are the `shownSize` of the screen_screenshot result the points were read from, ' +
  'and `screen_width` and `screen_height` are its `screenSize`; the server keeps no state, so pass them on every call. ' +
  `Points are ${IMAGE_POINT_RULE}. The server maps them to the real screen. `;

const IPHONE =
  'On a Physical iPhone (`device` is its UDID) Appium must be running and configured as in docs/physical-iphone-setup.md ' +
  '(APPIUM_URL, APPIUM_XCODE_ORG_ID, APPIUM_WDA_BUNDLE_ID), and the screen unit is points, not pixels: pass ' +
  '`screen_width` and `screen_height` from the `screenSize` of ui_dump, never from a screenshot, whose pixels are about ' +
  '2.5 times larger. A tap can open a purchase or send dialog: never confirm one, hand over. Errors there: ' +
  'APPIUM_UNAVAILABLE, GESTURE_FAILED. ';

const ERRORS =
  'Errors: INVALID_ARGUMENT (a point outside the image or a bad size, whose hint names the rule), DEVICE_NOT_FOUND, ' +
  'COMMAND_FAILED, COMMAND_TIMEOUT, ADB_NOT_FOUND, and DEVICE_NOT_BOOTED on a shut-down or still-booting device — ' +
  'call device_boot, then retry.';

const UI_TAP_DESCRIPTION =
  'Taps one point on the screen of a booted Android device or a Physical iPhone. `device` is the AVD name, adb serial or iPhone UDID; `x` and `y` ' +
  `locate the point in the image screen_screenshot returned. ${SIZE_ARGUMENTS}${IPHONE}` +
  'Returns `{ imagePoint, screenPoint }`, the point you gave and the real-screen point that was tapped. Success ' +
  'means the device accepted the command, not that anything reacted: take a new screenshot to check. ' +
  ERRORS;

const UI_SWIPE_DESCRIPTION =
  'Swipes from one point to another on the screen of a booted Android device or a Physical iPhone, for example to scroll a list. ' +
  '`device` is the AVD name, adb serial or iPhone UDID; `start_x`, `start_y`, `end_x` and `end_y` locate the two points in the ' +
  `image screen_screenshot returned. ${SIZE_ARGUMENTS}${IPHONE}` +
  `\`duration_ms\` is optional: ${SWIPE_DURATION_RULE}. Returns \`{ from, to, durationMs }\`, the real-screen points ` +
  'and the duration used. Success means the device accepted the command, not that anything moved: take a new ' +
  'screenshot to check. ' +
  ERRORS;

export interface GestureToolUseCases {
  readonly tap: Pick<TapScreen, 'execute'>;
  readonly swipe: Pick<SwipeScreen, 'execute'>;
}

export function gestureTools(useCases: GestureToolUseCases): ToolDefinition[] {
  return [
    defineTool({
      name: 'ui_tap',
      description: UI_TAP_DESCRIPTION,
      inputShape: {
        device: z.string(),
        x: z.number(),
        y: z.number(),
        image_width: z.number(),
        image_height: z.number(),
        screen_width: z.number(),
        screen_height: z.number(),
      },
      run: (input) =>
        useCases.tap.execute({
          device: input.device,
          x: input.x,
          y: input.y,
          imageWidth: input.image_width,
          imageHeight: input.image_height,
          screenWidth: input.screen_width,
          screenHeight: input.screen_height,
        }),
    }),
    defineTool({
      name: 'ui_swipe',
      description: UI_SWIPE_DESCRIPTION,
      inputShape: {
        device: z.string(),
        start_x: z.number(),
        start_y: z.number(),
        end_x: z.number(),
        end_y: z.number(),
        image_width: z.number(),
        image_height: z.number(),
        screen_width: z.number(),
        screen_height: z.number(),
        duration_ms: z.number().optional(),
      },
      run: (input) =>
        useCases.swipe.execute({
          device: input.device,
          startX: input.start_x,
          startY: input.start_y,
          endX: input.end_x,
          endY: input.end_y,
          imageWidth: input.image_width,
          imageHeight: input.image_height,
          screenWidth: input.screen_width,
          screenHeight: input.screen_height,
          durationMs: input.duration_ms,
        }),
    }),
  ];
}
