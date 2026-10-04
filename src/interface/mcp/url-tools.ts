import { z } from 'zod';
import type { OpenUrl } from '../../application/open-url.js';
import { URL_RULE } from '../../domain/url/url.js';
import { defineTool, type ToolDefinition } from './tool-definition.js';

const OPEN_URL_DESCRIPTION =
  'Opens a URL on a booted Android device by sending a VIEW intent; the app that handles the URL scheme comes to the ' +
  `foreground. \`device\` is the AVD name or adb serial. URL rule: ${URL_RULE}. On success it returns \`{ url }\`, the URL ` +
  'that was sent; success means the device accepted the intent, not that a page loaded, so call screen_screenshot or ' +
  'ui_dump to see what opened. No app can open the URL: URL_NOT_HANDLED, install an app that handles the scheme or use ' +
  'another URL. Other errors: INVALID_ARGUMENT (the URL breaks the rule, nothing is sent to the device), ' +
  'DEVICE_NOT_FOUND, DEVICE_NOT_BOOTED (call device_boot, then retry), COMMAND_TIMEOUT, COMMAND_FAILED.';

export interface UrlToolUseCases {
  readonly openUrl: Pick<OpenUrl, 'execute'>;
}

export function urlTools(useCases: UrlToolUseCases): ToolDefinition[] {
  return [
    defineTool({
      name: 'open_url',
      description: OPEN_URL_DESCRIPTION,
      inputShape: { device: z.string(), url: z.string() },
      run: (input) => useCases.openUrl.execute({ device: input.device, url: input.url }),
    }),
  ];
}
