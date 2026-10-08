import { DomainError } from '../../domain/shared/errors.js';
import type { AppiumSettings } from './appium-settings.js';

export interface AppiumResponse {
  readonly ok: boolean;
  readonly status: number;
  json(): Promise<unknown>;
}

export type AppiumFetch = (
  url: string,
  init: { method: 'GET' | 'POST'; headers?: Record<string, string>; body?: string },
) => Promise<AppiumResponse>;

interface WebDriverReply {
  readonly value?: unknown;
  readonly sessionId?: unknown;
}

const INVALID_SESSION = 'invalid session id';

type ReadFailureCode =
  | 'SCREENSHOT_FAILED'
  | 'UI_DUMP_FAILED'
  | 'GESTURE_FAILED'
  | 'INPUT_FAILED'
  | 'APP_CONTROL_FAILED';

const NOT_INSTALLED_MARKER = 'returned nil for';
const NO_URL_HANDLER_MARKER = 'LSApplicationWorkspaceErrorDomain Code=115';

type ReadResult = { kind: 'value'; value: unknown } | { kind: 'invalid-session'; message: string };

/**
 * Drives a physical iPhone through a running Appium server: reads screenshots, the lock state and the page source, and
 * sends taps and swipes in point coordinates. It never deletes a session or asks Appium to reset anything on the phone.
 */
export class AppiumSession {
  private readonly sessions = new Map<string, string>();

  constructor(
    private readonly fetchFn: AppiumFetch,
    private readonly readSettings: () => AppiumSettings,
  ) {}

  async screenshot(udid: string): Promise<Buffer> {
    const value = await this.withSession(udid, 'SCREENSHOT_FAILED', (settings, sessionId) =>
      this.read(settings, sessionId, 'SCREENSHOT_FAILED', 'GET', '/screenshot'),
    );
    if (typeof value !== 'string') {
      throw failure('SCREENSHOT_FAILED', 'Appium returned no screenshot data', 'value is not a string');
    }
    return Buffer.from(value, 'base64');
  }

  async pageSource(udid: string): Promise<string> {
    const value = await this.withSession(udid, 'UI_DUMP_FAILED', (settings, sessionId) =>
      this.read(settings, sessionId, 'UI_DUMP_FAILED', 'GET', '/source'),
    );
    if (typeof value !== 'string') {
      throw failure('UI_DUMP_FAILED', 'Appium returned no page source', 'value is not a string');
    }
    return value;
  }

  async isLocked(udid: string): Promise<boolean> {
    const body = JSON.stringify({ script: 'mobile: isLocked', args: [] });
    const value = await this.withSession(udid, 'SCREENSHOT_FAILED', (settings, sessionId) =>
      this.read(settings, sessionId, 'SCREENSHOT_FAILED', 'POST', '/execute/sync', body),
    );
    if (typeof value !== 'boolean') {
      throw failure('SCREENSHOT_FAILED', 'Appium could not tell whether the iPhone is locked', 'value is not a boolean');
    }
    return value;
  }

  async tap(udid: string, x: number, y: number): Promise<void> {
    await this.gesture(udid, { script: 'mobile: tap', args: [{ x, y }] });
  }

  async swipe(udid: string, fromX: number, fromY: number, toX: number, toY: number, durationMs: number): Promise<void> {
    await this.gesture(udid, {
      script: 'mobile: dragFromToForDuration',
      args: [{ fromX, fromY, toX, toY, duration: durationMs / 1000 }],
    });
  }

  async typeText(udid: string, text: string): Promise<void> {
    await this.withSession(udid, 'INPUT_FAILED', async (settings, sessionId) => {
      const active = await this.read(settings, sessionId, 'INPUT_FAILED', 'GET', '/element/active');
      if (active.kind !== 'value') return active;
      const elementId = elementIdOf(active.value);
      if (elementId === undefined) {
        throw failure('INPUT_FAILED', 'There is no focused text field on the iPhone', 'Appium returned no active element');
      }
      return this.read(settings, sessionId, 'INPUT_FAILED', 'POST', `/element/${elementId}/value`, JSON.stringify({ text }));
    });
  }

  async pressButton(udid: string, name: string): Promise<void> {
    await this.gesture(udid, { script: 'mobile: pressButton', args: [{ name }] }, 'INPUT_FAILED');
  }

  async launchApp(udid: string, bundleId: string): Promise<void> {
    const body = JSON.stringify({ script: 'mobile: launchApp', args: [{ bundleId }] });
    try {
      await this.withSession(udid, 'APP_CONTROL_FAILED', (settings, sessionId) =>
        this.read(settings, sessionId, 'APP_CONTROL_FAILED', 'POST', '/execute/sync', body),
      );
    } catch (error) {
      if (error instanceof DomainError && error.code === 'APP_CONTROL_FAILED' && error.message.includes(NOT_INSTALLED_MARKER)) {
        throw new DomainError('APP_NOT_INSTALLED', `${bundleId} is not installed on the iPhone`, 'Check the id with app_info.');
      }
      throw error;
    }
  }

  async openUrl(udid: string, url: string): Promise<void> {
    const body = JSON.stringify({ script: 'mobile: deepLink', args: [{ url }] });
    try {
      await this.withSession(udid, 'APP_CONTROL_FAILED', (settings, sessionId) =>
        this.read(settings, sessionId, 'APP_CONTROL_FAILED', 'POST', '/execute/sync', body),
      );
    } catch (error) {
      if (error instanceof DomainError && error.code === 'APP_CONTROL_FAILED' && error.message.includes(NO_URL_HANDLER_MARKER)) {
        throw new DomainError('URL_NOT_HANDLED', 'No app on the iPhone can open this URL', 'Install an app that handles the URL scheme, or use a different URL');
      }
      throw error;
    }
  }

  async terminateApp(udid: string, bundleId: string): Promise<void> {
    const body = JSON.stringify({ script: 'mobile: terminateApp', args: [{ bundleId }] });
    await this.withSession(udid, 'APP_CONTROL_FAILED', (settings, sessionId) =>
      this.read(settings, sessionId, 'APP_CONTROL_FAILED', 'POST', '/execute/sync', body),
    );
  }

  async removeApp(udid: string, bundleId: string): Promise<void> {
    const body = JSON.stringify({ script: 'mobile: removeApp', args: [{ bundleId }] });
    await this.withSession(udid, 'APP_CONTROL_FAILED', (settings, sessionId) =>
      this.read(settings, sessionId, 'APP_CONTROL_FAILED', 'POST', '/execute/sync', body),
    );
  }

  async appDetails(udid: string, bundleId: string): Promise<{ versionName?: string } | undefined> {
    for (const applicationType of ['User', 'System']) {
      const entry = (await this.listApps(udid, applicationType))[bundleId];
      if (entry === undefined) continue;
      const version = entry !== null && typeof entry === 'object'
        ? (entry as Record<string, unknown>)['CFBundleShortVersionString']
        : undefined;
      return typeof version === 'string' && version !== '' ? { versionName: version } : {};
    }
    return undefined;
  }

  async userAppIds(udid: string): Promise<string[]> {
    return Object.keys(await this.listApps(udid, 'User'));
  }

  private async listApps(udid: string, applicationType: string): Promise<Record<string, unknown>> {
    const body = JSON.stringify({ script: 'mobile: listApps', args: [{ applicationType }] });
    const value = await this.withSession(udid, 'APP_CONTROL_FAILED', (settings, sessionId) =>
      this.read(settings, sessionId, 'APP_CONTROL_FAILED', 'POST', '/execute/sync', body),
    );
    if (value === null || typeof value !== 'object' || Array.isArray(value)) {
      throw failure('APP_CONTROL_FAILED', 'Appium returned no app list', 'value is not an object');
    }
    return value as Record<string, unknown>;
  }

  private async gesture(
    udid: string,
    command: { script: string; args: unknown[] },
    code: 'GESTURE_FAILED' | 'INPUT_FAILED' = 'GESTURE_FAILED',
  ): Promise<void> {
    const body = JSON.stringify(command);
    await this.withSession(udid, code, (settings, sessionId) =>
      this.read(settings, sessionId, code, 'POST', '/execute/sync', body),
    );
  }

  private async withSession(
    udid: string,
    code: ReadFailureCode,
    run: (settings: AppiumSettings, sessionId: string) => Promise<ReadResult>,
  ): Promise<unknown> {
    const settings = this.readSettings();
    const cached = this.sessions.get(udid);
    if (cached !== undefined) {
      const reply = await run(settings, cached);
      if (reply.kind === 'value') return reply.value;
      this.sessions.delete(udid);
    }
    const sessionId = await this.openSession(settings, udid);
    const reply = await run(settings, sessionId);
    if (reply.kind === 'value') return reply.value;
    this.sessions.delete(udid);
    throw new DomainError(
      code,
      `Appium lost the session for ${udid} again: ${reply.message}`,
      hintFor(code),
    );
  }

  private async openSession(settings: AppiumSettings, udid: string): Promise<string> {
    const body = {
      capabilities: {
        alwaysMatch: {
          platformName: 'iOS',
          'appium:automationName': 'XCUITest',
          'appium:udid': udid,
          'appium:xcodeOrgId': settings.teamId,
          'appium:xcodeSigningId': 'Apple Development',
          'appium:updatedWDABundleId': settings.wdaBundleId,
          'appium:allowProvisioningDeviceRegistration': true,
          'appium:wdaLaunchTimeout': 180000,
        },
      },
    };
    const reply = await this.send(settings, 'POST', '/session', JSON.stringify(body));
    if (!reply.ok) throw failure('APPIUM_UNAVAILABLE', 'Appium could not open a session', reply.message);
    const sessionId = reply.body.value && typeof reply.body.value === 'object'
      ? (reply.body.value as { sessionId?: unknown }).sessionId
      : reply.body.sessionId;
    if (typeof sessionId !== 'string') {
      throw failure('APPIUM_UNAVAILABLE', 'Appium answered without a session id', 'no sessionId in reply');
    }
    this.sessions.set(udid, sessionId);
    return sessionId;
  }

  private async read(
    settings: AppiumSettings,
    sessionId: string,
    code: ReadFailureCode,
    method: 'GET' | 'POST',
    path: string,
    body?: string,
  ): Promise<ReadResult> {
    const reply = await this.send(settings, method, `/session/${sessionId}${path}`, body);
    if (!reply.ok) {
      if (reply.message.includes(INVALID_SESSION)) return { kind: 'invalid-session', message: reply.message };
      throw failure(code, 'Appium could not answer the request', reply.message);
    }
    return { kind: 'value', value: reply.body.value };
  }

  private async send(
    settings: AppiumSettings,
    method: 'GET' | 'POST',
    path: string,
    body?: string,
  ): Promise<{ ok: boolean; message: string; body: WebDriverReply }> {
    const url = `${settings.url.replace(/\/+$/, '')}${path}`;
    let response: AppiumResponse;
    try {
      response = await this.fetchFn(
        url,
        body === undefined ? { method } : { method, headers: { 'Content-Type': 'application/json' }, body },
      );
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      throw new DomainError(
        'APPIUM_UNAVAILABLE',
        `Appium did not answer at ${settings.url}: ${reason}`,
        `Start Appium with "appium --address 127.0.0.1 --port 4723" and check APPIUM_URL (${settings.url}); see docs/physical-iphone-setup.md.`,
      );
    }
    const parsed = await response.json().catch(() => ({}));
    const reply = (parsed !== null && typeof parsed === 'object' ? parsed : {}) as WebDriverReply;
    return { ok: response.ok, message: describeFailure(response.status, reply), body: reply };
  }
}

const retryHint = 'Unlock the phone, keep it connected, and try again.';
const gestureHint = 'Unlock the phone, keep it connected, and look at the screen; a gesture may have been refused.';

const inputHint = 'Unlock the phone, tap into a text field and try again.';

const appControlHint = 'Unlock the phone and try again.';

const hintFor = (code: ReadFailureCode): string =>
  code === 'GESTURE_FAILED'
    ? gestureHint
    : code === 'INPUT_FAILED'
      ? inputHint
      : code === 'APP_CONTROL_FAILED'
        ? appControlHint
        : retryHint;

const failure = (code: ReadFailureCode | 'APPIUM_UNAVAILABLE', message: string, detail: string): DomainError =>
  new DomainError(code, `${message}: ${detail}`, code === 'APPIUM_UNAVAILABLE'
    ? 'Check the phone is connected, unlocked and trusts this Mac, and read the Appium log; see docs/physical-iphone-setup.md.'
    : hintFor(code));

const elementIdOf = (value: unknown): string | undefined => {
  if (value === null || typeof value !== 'object') return undefined;
  const reference = value as Record<string, unknown>;
  const id = reference['element-6066-11e4-a52e-4f735466cecf'] ?? reference['ELEMENT'];
  return typeof id === 'string' && id !== '' ? id : undefined;
};

const describeFailure = (status: number, reply: WebDriverReply): string => {
  const value = reply.value;
  if (value !== null && typeof value === 'object') {
    const { error, message } = value as { error?: unknown; message?: unknown };
    const text = [error, message].filter((part): part is string => typeof part === 'string').join(': ');
    if (text !== '') return text;
  }
  return `HTTP ${status}`;
};
