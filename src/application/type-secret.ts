import type { DeviceCatalog } from '../domain/device/device-catalog.js';
import { isPhysical } from '../domain/device/device.js';
import { AppId } from '../domain/app/app-id.js';
import type { TextTyper } from '../domain/input/text-typer.js';
import { TypedText, TYPED_TEXT_RULE } from '../domain/input/typed-text.js';
import { SecretKey } from '../domain/secret/secret-key.js';
import type { SecretStore } from '../domain/secret/secret-store.js';
import { TotpSeed } from '../domain/secret/totp-seed.js';
import type { ForegroundAppReader } from '../domain/screen/foreground-app-reader.js';
import { DomainError } from '../domain/shared/errors.js';
import type { UiElement } from '../domain/ui/ui-tree.js';
import type { UiTreeReader } from '../domain/ui/ui-tree-reader.js';
import { lookUpBootedDevice } from './device-lookup.js';

export interface TypeSecretInput {
  readonly device: string;
  readonly appId: string;
  readonly kind: string;
}

export interface TypeSecretResult {
  readonly ok: true;
  readonly length: number;
}

const TOTP_MIN_REMAINING_MS = 3000;
const TOTP_STEP_MARGIN_MS = 50;

const isEditable = (element: UiElement): boolean => element.password === true || element.type.includes('EditText');

const IPHONE_FIELD_TYPES = new Set(['XCUIElementTypeTextField', 'XCUIElementTypeSecureTextField', 'XCUIElementTypeTextView', 'XCUIElementTypeSearchField']);

export class TypeSecret {
  constructor(
    private readonly catalogs: readonly DeviceCatalog[],
    private readonly uiTreeReader: UiTreeReader,
    private readonly foregroundAppReader: ForegroundAppReader,
    private readonly secrets: SecretStore,
    private readonly typer: TextTyper,
    private readonly sleep: (ms: number) => Promise<void>,
    private readonly now: () => number,
  ) {}

  async execute(input: TypeSecretInput): Promise<TypeSecretResult> {
    const device = await lookUpBootedDevice(this.catalogs, input.device);
    const appId = AppId.parse(input.appId);
    const key = SecretKey.of(appId, input.kind);
    const value = this.secrets.read(key);
    if (value === undefined) {
      throw new DomainError('SECRET_NOT_SET', `Secret ${key} is not set`, `Set the environment variable ${key} for the emulator-mcp server and restart it.`);
    }
    const totpSeed = input.kind === 'totp' ? this.parseSeed(key, value) : undefined;
    const typedValue = totpSeed === undefined ? this.parseValue(key, value) : undefined;

    const foreground = await this.foregroundAppReader.read(device);
    if (foreground?.package !== appId) {
      throw new DomainError(
        'WRONG_FOREGROUND_APP',
        `${appId} is not the app in the foreground (it is ${foreground?.package ?? 'unknown'}), so nothing was typed`,
        'Launch the app and open its sign-in screen first.',
      );
    }

    const elements = (await this.uiTreeReader.read(device)).elements;
    if (isPhysical(device)) {
      this.requireIphoneField(elements, input.kind);
    } else {
      this.requireAndroidField(elements);
    }

    const text = totpSeed === undefined ? (typedValue as TypedText) : await this.freshCode(totpSeed);
    try {
      await this.typer.type(device, text);
    } catch {
      throw new DomainError('COMMAND_FAILED', 'The device could not type the Secret', 'Check the device and the focused field, then try again.');
    }
    return { ok: true, length: text.length };
  }

  private requireAndroidField(elements: readonly UiElement[]): void {
    const focused = elements.filter((element) => element.focused === true);
    if (focused.length !== 1 || !isEditable(focused[0] as UiElement)) {
      throw new DomainError(
        'FIELD_NOT_READY',
        `Expected exactly one focused editable field, found ${String(focused.length)} focused element(s)${focused.length === 1 ? ' that is not editable' : ''}, so nothing was typed`,
        'Tap the sign-in field with ui_tap_element or ui_tap, then call ui_type_secret again.',
      );
    }
  }

  private requireIphoneField(elements: readonly UiElement[], kind: string): void {
    const wantsSecure = kind === 'password';
    const focusedFields = elements.filter((element) => element.focused === true && IPHONE_FIELD_TYPES.has(element.type));
    const matching = focusedFields.filter((element) => (element.password === true) === wantsSecure);
    if (matching.length === 1) return;
    const wanted = wantsSecure ? 'secure text field' : 'text field that is not a secure one';
    throw new DomainError(
      'FIELD_NOT_READY',
      `Expected exactly one ${wanted} with the keyboard up, found ${String(matching.length)} (${String(focusedFields.length)} input(s) with the keyboard up), so nothing was typed`,
      'Tap the sign-in field, dismiss any autofill sheet over the keyboard, then call ui_type_secret again.',
    );
  }

  private parseSeed(key: SecretKey, value: string): TotpSeed {
    try {
      return TotpSeed.parse(value);
    } catch {
      throw new DomainError(
        'INVALID_ARGUMENT',
        `The value of ${key} is not a valid TOTP seed`,
        "Use the base32 text key from the service's two-factor setup screen.",
      );
    }
  }

  private async freshCode(seed: TotpSeed): Promise<TypedText> {
    const remaining = TotpSeed.msUntilNextStep(this.now());
    if (remaining < TOTP_MIN_REMAINING_MS) {
      await this.sleep(remaining + TOTP_STEP_MARGIN_MS);
    }
    return TypedText.parse(TotpSeed.codeAt(seed, this.now()));
  }

  private parseValue(key: SecretKey, value: string): TypedText {
    try {
      return TypedText.parse(value);
    } catch {
      throw new DomainError('INVALID_ARGUMENT', `The value of ${key} cannot be typed`, `Use ${TYPED_TEXT_RULE}.`);
    }
  }
}
