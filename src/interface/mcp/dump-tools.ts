import { z } from 'zod';
import type { DumpUi } from '../../application/dump-ui.js';
import { defineTool, type ToolDefinition } from './tool-definition.js';

const UI_DUMP_DESCRIPTION =
  'Reads the UI tree of the screen of a booted Android device or of a connected iPhone. `device` is the AVD name or adb serial, or the UDID of an iPhone from device_list. Returns ' +
  '`{ screenSize: { width, height }, elements }`, where `elements` is a flat list and each element is ' +
  '`{ bounds: { left, top, right, bottom }, text, type, id }`: `bounds` and `screenSize` are real screen pixels on Android and points on the iPhone, `text` is the ' +
  'visible label (empty when there is none), `type` is the widget class name, and `id` is the resource id on Android and the accessibility identifier on the iPhone ' +
  '(empty when the app sets none). Every node of the tree is returned, none is left out, so the list can be long on a busy screen; ' +
  'a container is an element like any other. To tap an element, pass the centre of its bounds as `x` and `y` to ' +
  '`ui_tap`, with `image_width` and `screen_width` both set to the `screenSize` width and `image_height` and ' +
  '`screen_height` both set to the `screenSize` height this result returned. A screen the device cannot read (for ' +
  'example a secure or fully custom-drawn one) returns few or no elements. Errors: DEVICE_NOT_FOUND, ' +
  'DEVICE_NOT_BOOTED on a shut-down or still-booting device (call device_boot, then retry), COMMAND_TIMEOUT, ' +
  'APPIUM_UNAVAILABLE (the iPhone needs Appium running), and UI_DUMP_FAILED (the device did not produce a UI tree — ' +
  'try again; on a locked iPhone it says to unlock the phone by hand). Only ui_dump reads the iPhone; the other UI Tools do not find it.';

export interface DumpToolUseCases {
  readonly dumpUi: Pick<DumpUi, 'execute'>;
}

export function dumpTools(useCases: DumpToolUseCases): ToolDefinition[] {
  return [
    defineTool({
      name: 'ui_dump',
      description: UI_DUMP_DESCRIPTION,
      inputShape: { device: z.string() },
      run: (input) => useCases.dumpUi.execute({ device: input.device }),
    }),
  ];
}
