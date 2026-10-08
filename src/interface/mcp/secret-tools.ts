import { z } from 'zod';
import type { TypeSecret } from '../../application/type-secret.js';
import { SECRET_KINDS } from '../../domain/secret/secret-key.js';
import { TYPED_TEXT_RULE } from '../../domain/input/typed-text.js';
import { defineTool, type ToolDefinition } from './tool-definition.js';

const UI_TYPE_SECRET_DESCRIPTION =
  'Types a stored login Secret into the field that is already focused on a booted Android device or a Physical iPhone, so the value ' +
  'never passes through this conversation. `device` is the AVD name or adb serial; `app_id` is the package name of ' +
  'the app being signed in to; `kind` is `user`, `password` or `totp`. The server reads the value from its own environment ' +
  'variable APP_USER_<PACKAGE>, APP_PASS_<PACKAGE> or APP_TOTP_<PACKAGE> (package upper-cased, dots as underscores; an app id with an ' +
  `underscore is refused) and the value must follow the ui_type rule: ${TYPED_TEXT_RULE}. ` +
  'For `totp` the variable holds the base32 seed and the current 6-digit one-time code is typed instead; it may wait up to about 3 seconds for a fresh code. It types only when ' +
  '`app_id` is the app in the foreground and exactly one editable field is focused; focus the field first with ui_tap_element. ' +
  'On an iPhone `password` needs exactly one secure field and `user` or `totp` exactly one non-secure text field, with the keyboard up (dismiss any autofill sheet over it). ' +
  'Returns `{ ok, length }` and never the value. The value appears in the host process list while it is typed. ' +
  'Do not take a screenshot or ui_dump between typing a Secret and tapping sign-in: both can show the typed text or the code. Errors: SECRET_NOT_SET (names only the variable), ' +
  'WRONG_FOREGROUND_APP, FIELD_NOT_READY, INVALID_ARGUMENT (also a `totp` value that is not a valid base32 seed), COMMAND_FAILED, DEVICE_NOT_FOUND, UI_DUMP_FAILED, ' +
  'and DEVICE_NOT_BOOTED on a shut-down or still-booting device — call device_boot, then retry.';

export interface SecretToolUseCases {
  readonly typeSecret: Pick<TypeSecret, 'execute'>;
}

export function secretTools(useCases: SecretToolUseCases): ToolDefinition[] {
  return [
    defineTool({
      name: 'ui_type_secret',
      description: UI_TYPE_SECRET_DESCRIPTION,
      inputShape: { device: z.string(), app_id: z.string(), kind: z.enum(SECRET_KINDS) },
      run: (input) => useCases.typeSecret.execute({ device: input.device, appId: input.app_id, kind: input.kind }),
    }),
  ];
}
