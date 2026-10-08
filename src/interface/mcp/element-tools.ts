import { z } from 'zod';
import type { TapElement } from '../../application/tap-element.js';
import { SELECTOR_RULE } from '../../domain/ui/selector.js';
import { defineTool, type ToolDefinition } from './tool-definition.js';

const UI_TAP_ELEMENT_DESCRIPTION =
  'Taps the one UI element on the screen of a booted Android device or a Physical iPhone whose `text` and/or `id` equals the given value ' +
  `exactly. \`device\` is the AVD name, adb serial or iPhone UDID; on the iPhone Appium must be running (APPIUM_URL, APPIUM_XCODE_ORG_ID, APPIUM_WDA_BUNDLE_ID), bounds are in points as in ui_dump, and a tap can open a purchase or send dialog that you must never confirm. Selector: ${SELECTOR_RULE}. The screen is read fresh on every call ` +
  'and this Tool neither scrolls nor waits, so an element that is off screen or not drawn yet is not found. On success it ' +
  'returns `{ element: { bounds, text, type, id }, screenPoint: { x, y } }`, the element that was tapped and the centre of ' +
  'its bounds in real screen pixels; success means the device accepted the tap, not that the app reacted, so call ui_dump ' +
  'or screen_screenshot to see the new screen. No element matches: ELEMENT_NOT_FOUND, call ui_dump to see what is on ' +
  'screen. Several elements match: ELEMENT_NOT_UNIQUE, the answer gives the count and lists the first 5 matching ' +
  'elements with their bounds, and nothing is tapped; give both text and id, or use ui_tap for a tap by coordinates. ' +
  'The same applies to an element whose bounds have no tappable area on screen (ELEMENT_NOT_FOUND). Other errors: ' +
  'INVALID_ARGUMENT, DEVICE_NOT_FOUND, DEVICE_NOT_BOOTED (call device_boot, then retry), UI_DUMP_FAILED, APPIUM_UNAVAILABLE, GESTURE_FAILED, ' +
  'COMMAND_TIMEOUT, COMMAND_FAILED.';

export interface ElementToolUseCases {
  readonly tapElement: Pick<TapElement, 'execute'>;
}

export function elementTools(useCases: ElementToolUseCases): ToolDefinition[] {
  return [
    defineTool({
      name: 'ui_tap_element',
      description: UI_TAP_ELEMENT_DESCRIPTION,
      inputShape: { device: z.string(), text: z.string().optional(), id: z.string().optional() },
      run: (input) => useCases.tapElement.execute({ device: input.device, text: input.text, id: input.id }),
    }),
  ];
}
