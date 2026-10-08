import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DomainError } from '../../domain/shared/errors.js';
import { AppiumSession, type AppiumFetch } from './appium-session.js';
import type { AppiumSettings } from './appium-settings.js';

const UDID = '00008110-000C65C82132801E';
const SETTINGS: AppiumSettings = { url: 'http://127.0.0.1:4723', teamId: 'ABCDE12345', wdaBundleId: 'com.example.WDA' };
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47]);

type Reply = { status?: number; body: unknown } | Error;

const scripted = (replies: Reply[]) => {
  const calls: { method: string; url: string; body?: string }[] = [];
  const fetchFn: AppiumFetch = (url, init) => {
    calls.push({ method: init.method, url, ...(init.body === undefined ? {} : { body: init.body }) });
    const next = replies.shift();
    if (next === undefined) return Promise.reject(new Error('unexpected request'));
    if (next instanceof Error) return Promise.reject(next);
    const status = next.status ?? 200;
    return Promise.resolve({ ok: status < 300, status, json: () => Promise.resolve(next.body) });
  };
  return { calls, session: new AppiumSession(fetchFn, () => SETTINGS) };
};

const opened = (id: string): Reply => ({ body: { value: { sessionId: id, capabilities: {} } } });
const shot: Reply = { body: { value: PNG.toString('base64') } };
const invalid: Reply = { status: 404, body: { value: { error: 'invalid session id', message: 'gone' } } };

describe('AppiumSession', () => {
  it('opens a session, then reads the screenshot as PNG bytes', async () => {
    const { session, calls } = scripted([opened('s1'), shot]);
    expect(await session.screenshot(UDID)).toEqual(PNG);
    expect(calls.map((c) => `${c.method} ${c.url}`)).toEqual([
      'POST http://127.0.0.1:4723/session',
      'GET http://127.0.0.1:4723/session/s1/screenshot',
    ]);
  });

  it('reuses the session for the second screenshot', async () => {
    const { session, calls } = scripted([opened('s1'), shot, shot]);
    await session.screenshot(UDID);
    await session.screenshot(UDID);
    expect(calls.filter((c) => c.method === 'POST')).toHaveLength(1);
    expect(calls.filter((c) => c.method === 'GET')).toHaveLength(2);
  });

  it('re-opens once on an invalid session id and retries the read', async () => {
    const { session, calls } = scripted([opened('s1'), shot, invalid, opened('s2'), shot]);
    await session.screenshot(UDID);
    expect(await session.screenshot(UDID)).toEqual(PNG);
    expect(calls.map((c) => `${c.method} ${c.url}`).slice(2)).toEqual([
      'GET http://127.0.0.1:4723/session/s1/screenshot',
      'POST http://127.0.0.1:4723/session',
      'GET http://127.0.0.1:4723/session/s2/screenshot',
    ]);
  });

  it('surfaces a second invalid session id instead of looping', async () => {
    const { session, calls } = scripted([opened('s1'), shot, invalid, opened('s2'), invalid]);
    await session.screenshot(UDID);
    await expect(session.screenshot(UDID)).rejects.toMatchObject({ code: 'SCREENSHOT_FAILED' });
    expect(calls.filter((c) => c.method === 'POST')).toHaveLength(2);
  });

  it('turns connection refused into APPIUM_UNAVAILABLE with a start hint', async () => {
    const { session } = scripted([new TypeError('fetch failed: ECONNREFUSED')]);
    const error = await session.screenshot(UDID).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(DomainError);
    const failure = error as DomainError;
    expect(failure.code).toBe('APPIUM_UNAVAILABLE');
    expect(failure.hint).toContain('appium');
    expect(failure.hint).toContain('http://127.0.0.1:4723');
  });

  it('reports a rejected session with the Appium message and no Team ID', async () => {
    const { session } = scripted([
      { status: 500, body: { value: { error: 'session not created', message: 'no provisioning profile' } } },
    ]);
    const error = (await session.screenshot(UDID).catch((e: unknown) => e)) as DomainError;
    expect(error.code).toBe('APPIUM_UNAVAILABLE');
    expect(error.message).toContain('no provisioning profile');
    expect(`${error.message} ${error.hint}`).not.toContain(SETTINGS.teamId);
  });

  it('turns a screenshot failure into SCREENSHOT_FAILED with the Appium message', async () => {
    const { session } = scripted([
      opened('s1'),
      { status: 500, body: { value: { error: 'unknown error', message: 'device locked' } } },
    ]);
    const error = (await session.screenshot(UDID).catch((e: unknown) => e)) as DomainError;
    expect(error.code).toBe('SCREENSHOT_FAILED');
    expect(error.message).toContain('device locked');
  });

  it('sends only the listed capabilities and only session and screenshot URLs', async () => {
    const { session, calls } = scripted([opened('s1'), shot]);
    await session.screenshot(UDID);
    const body = JSON.parse(calls[0]?.body ?? '{}') as { capabilities: { alwaysMatch: Record<string, unknown> } };
    expect(Object.keys(body.capabilities.alwaysMatch).sort()).toEqual(
      [
        'appium:allowProvisioningDeviceRegistration',
        'appium:automationName',
        'appium:udid',
        'appium:updatedWDABundleId',
        'appium:wdaLaunchTimeout',
        'appium:xcodeOrgId',
        'appium:xcodeSigningId',
        'platformName',
      ].sort(),
    );
    expect(calls.map((c) => c.url)).toEqual([
      'http://127.0.0.1:4723/session',
      'http://127.0.0.1:4723/session/s1/screenshot',
    ]);
    expect(calls.some((c) => c.method !== 'GET' && c.method !== 'POST')).toBe(false);
  });
});

describe('AppiumSession.isLocked', () => {
  const script = JSON.stringify({ script: 'mobile: isLocked', args: [] });

  it('asks mobile: isLocked through execute/sync on the cached session', async () => {
    const { session, calls } = scripted([opened('s1'), { body: { value: true } }]);
    expect(await session.isLocked(UDID)).toBe(true);
    expect(calls[1]).toMatchObject({ method: 'POST', url: 'http://127.0.0.1:4723/session/s1/execute/sync', body: script });
  });

  it('rejects a non-boolean answer as SCREENSHOT_FAILED', async () => {
    const { session } = scripted([opened('s1'), { body: { value: null } }]);
    await expect(session.isLocked(UDID)).rejects.toMatchObject({ code: 'SCREENSHOT_FAILED' });
  });
});

describe('AppiumSession.pageSource', () => {
  const XML = '<?xml version="1.0"?><AppiumAUT><XCUIElementTypeApplication/></AppiumAUT>';
  const source: Reply = { body: { value: XML } };

  it('reads the page source text from GET /source', async () => {
    const { session, calls } = scripted([opened('s1'), source]);
    expect(await session.pageSource(UDID)).toBe(XML);
    expect(calls[1]).toMatchObject({ method: 'GET', url: 'http://127.0.0.1:4723/session/s1/source' });
  });

  it('shares one session between a screenshot and a page source', async () => {
    const { session, calls } = scripted([opened('s1'), shot, source]);
    await session.screenshot(UDID);
    await session.pageSource(UDID);
    expect(calls.filter((c) => c.method === 'POST')).toHaveLength(1);
    expect(calls[2]?.url).toBe('http://127.0.0.1:4723/session/s1/source');
  });

  it('re-opens once on an invalid session id, then a second one fails as UI_DUMP_FAILED', async () => {
    const reopened = scripted([opened('s1'), source, invalid, opened('s2'), source]);
    await reopened.session.pageSource(UDID);
    expect(await reopened.session.pageSource(UDID)).toBe(XML);
    expect(reopened.calls.filter((c) => c.method === 'POST')).toHaveLength(2);

    const looping = scripted([opened('s1'), source, invalid, opened('s2'), invalid]);
    await looping.session.pageSource(UDID);
    await expect(looping.session.pageSource(UDID)).rejects.toMatchObject({ code: 'UI_DUMP_FAILED' });
    expect(looping.calls.filter((c) => c.method === 'POST')).toHaveLength(2);
  });

  it('rejects a non-string value as UI_DUMP_FAILED with a hint', async () => {
    const { session } = scripted([opened('s1'), { body: { value: { tree: 1 } } }]);
    const error = (await session.pageSource(UDID).catch((e: unknown) => e)) as DomainError;
    expect(error.code).toBe('UI_DUMP_FAILED');
    expect(error.message).toContain('value is not a string');
    expect(error.hint).toContain('try again');
    expect(error.hint).not.toContain('screenshot');
  });

  it('reports an HTTP error from /source as UI_DUMP_FAILED with the Appium message', async () => {
    const { session } = scripted([
      opened('s1'),
      { status: 500, body: { value: { error: 'unknown error', message: 'snapshot timed out' } } },
    ]);
    const error = (await session.pageSource(UDID).catch((e: unknown) => e)) as DomainError;
    expect(error.code).toBe('UI_DUMP_FAILED');
    expect(error.message).toContain('snapshot timed out');
    expect(error.hint).not.toBe('');
  });

  it('keeps APPIUM_UNAVAILABLE for an unreachable Appium', async () => {
    const { session } = scripted([new TypeError('fetch failed: ECONNREFUSED')]);
    const error = (await session.pageSource(UDID).catch((e: unknown) => e)) as DomainError;
    expect(error.code).toBe('APPIUM_UNAVAILABLE');
    expect(error.hint).not.toBe('');
  });

  it('keeps APPIUM_UNAVAILABLE when the settings are not set', async () => {
    const session = new AppiumSession(() => Promise.reject(new Error('unused')), () => {
      throw new DomainError('APPIUM_UNAVAILABLE', 'APPIUM_TEAM_ID is not set', 'Set it; see docs/physical-iphone-setup.md.');
    });
    const error = (await session.pageSource(UDID).catch((e: unknown) => e)) as DomainError;
    expect(error.code).toBe('APPIUM_UNAVAILABLE');
    expect(error.hint).not.toBe('');
  });
});

describe('AppiumSession gestures', () => {
  const done: Reply = { body: { value: null } };
  const sent = (calls: { body?: string }[], index: number): unknown => JSON.parse(calls[index]?.body ?? 'null');

  it('sends a tap as mobile: tap with x and y', async () => {
    const { session, calls } = scripted([opened('s1'), done]);
    await session.tap(UDID, 120, 340);
    expect(calls[1]).toMatchObject({ method: 'POST', url: 'http://127.0.0.1:4723/session/s1/execute/sync' });
    expect(sent(calls, 1)).toEqual({ script: 'mobile: tap', args: [{ x: 120, y: 340 }] });
  });

  it('sends a swipe as mobile: dragFromToForDuration with the duration in seconds', async () => {
    const { session, calls } = scripted([opened('s1'), done]);
    await session.swipe(UDID, 10, 20, 30, 40, 800);
    expect(sent(calls, 1)).toEqual({
      script: 'mobile: dragFromToForDuration',
      args: [{ fromX: 10, fromY: 20, toX: 30, toY: 40, duration: 0.8 }],
    });
  });

  it('shares one session between a screenshot, a tap and a swipe', async () => {
    const { session, calls } = scripted([opened('s1'), shot, done, done]);
    await session.screenshot(UDID);
    await session.tap(UDID, 1, 2);
    await session.swipe(UDID, 1, 2, 3, 4, 300);
    expect(calls.filter((c) => c.url.endsWith('/session'))).toHaveLength(1);
  });

  it('re-opens once on an invalid session id and repeats the tap', async () => {
    const { session, calls } = scripted([opened('s1'), done, invalid, opened('s2'), done]);
    await session.tap(UDID, 1, 2);
    await session.tap(UDID, 3, 4);
    expect(calls.map((c) => c.url).slice(2)).toEqual([
      'http://127.0.0.1:4723/session/s1/execute/sync',
      'http://127.0.0.1:4723/session',
      'http://127.0.0.1:4723/session/s2/execute/sync',
    ]);
    expect(sent(calls, 4)).toEqual({ script: 'mobile: tap', args: [{ x: 3, y: 4 }] });
  });

  it('turns an Appium error reply into GESTURE_FAILED with a hint', async () => {
    const { session } = scripted([
      opened('s1'),
      { status: 500, body: { value: { error: 'unknown error', message: 'device locked' } } },
    ]);
    const error = (await session.tap(UDID, 1, 2).catch((e: unknown) => e)) as DomainError;
    expect(error.code).toBe('GESTURE_FAILED');
    expect(error.message).toContain('device locked');
    expect(error.hint).toContain('Unlock the phone');
  });

  it('turns a second invalid session id into GESTURE_FAILED', async () => {
    const { session } = scripted([opened('s1'), done, invalid, opened('s2'), invalid]);
    await session.tap(UDID, 1, 2);
    await expect(session.swipe(UDID, 1, 2, 3, 4, 300)).rejects.toMatchObject({ code: 'GESTURE_FAILED' });
  });

  it('keeps APPIUM_UNAVAILABLE when Appium is unreachable', async () => {
    const { session } = scripted([new TypeError('fetch failed: ECONNREFUSED')]);
    const error = (await session.swipe(UDID, 1, 2, 3, 4, 300).catch((e: unknown) => e)) as DomainError;
    expect(error.code).toBe('APPIUM_UNAVAILABLE');
    expect(error.hint).toContain('appium');
  });
  describe('input', () => {
    const active: Reply = { body: { value: { 'element-6066-11e4-a52e-4f735466cecf': 'E1' } } };

    it('finds the active element, then posts the text to it unchanged', async () => {
      const text = 'He said "é日本 ✓"\n@ \\ end';
      const { session, calls } = scripted([opened('s1'), active, done]);
      await session.typeText(UDID, text);
      expect(calls.slice(1).map((c) => `${c.method} ${c.url}`)).toEqual([
        'GET http://127.0.0.1:4723/session/s1/element/active',
        'POST http://127.0.0.1:4723/session/s1/element/E1/value',
      ]);
      expect(calls[2]?.body).toBe(JSON.stringify({ text }));
    });

    it('accepts the legacy ELEMENT key for the active element', async () => {
      const { session, calls } = scripted([opened('s1'), { body: { value: { ELEMENT: 'E9' } } }, done]);
      await session.typeText(UDID, 'a');
      expect(calls[2]?.url).toBe('http://127.0.0.1:4723/session/s1/element/E9/value');
    });

    it('sends a button as mobile: pressButton with the name', async () => {
      const { session, calls } = scripted([opened('s1'), done]);
      await session.pressButton(UDID, 'volumeUp');
      expect(calls[1]).toMatchObject({ method: 'POST', url: 'http://127.0.0.1:4723/session/s1/execute/sync' });
      expect(sent(calls, 1)).toEqual({ script: 'mobile: pressButton', args: [{ name: 'volumeUp' }] });
    });

    it('retries typing once after a lost session', async () => {
      const { session, calls } = scripted([opened('s1'), done, invalid, opened('s2'), active, done]);
      await session.pressButton(UDID, 'home');
      await session.typeText(UDID, 'hi');
      expect(calls.map((c) => c.url).slice(2)).toEqual([
        'http://127.0.0.1:4723/session/s1/element/active',
        'http://127.0.0.1:4723/session',
        'http://127.0.0.1:4723/session/s2/element/active',
        'http://127.0.0.1:4723/session/s2/element/E1/value',
      ]);
    });

    it('retries a button once after a lost session and then gives INPUT_FAILED', async () => {
      const { session } = scripted([opened('s1'), done, invalid, opened('s2'), invalid]);
      await session.pressButton(UDID, 'home');
      await expect(session.pressButton(UDID, 'home')).rejects.toMatchObject({ code: 'INPUT_FAILED' });
    });

    it('turns a refused button into INPUT_FAILED with the phone hint', async () => {
      const { session } = scripted([
        opened('s1'),
        { status: 500, body: { value: { error: 'unknown error', message: "The button 'power' is not supported" } } },
      ]);
      const error = (await session.pressButton(UDID, 'power').catch((e: unknown) => e)) as DomainError;
      expect(error.code).toBe('INPUT_FAILED');
      expect(error.message).toContain('not supported');
      expect(error.hint).toBe('Unlock the phone, tap into a text field and try again.');
    });

    it('turns a stale element into INPUT_FAILED', async () => {
      const { session } = scripted([
        opened('s1'),
        active,
        { status: 404, body: { value: { error: 'stale element reference', message: 'gone' } } },
      ]);
      await expect(session.typeText(UDID, 'x')).rejects.toMatchObject({ code: 'INPUT_FAILED' });
    });

    it('turns a missing active element into INPUT_FAILED', async () => {
      const { session } = scripted([opened('s1'), { body: { value: null } }]);
      const error = (await session.typeText(UDID, 'x').catch((e: unknown) => e)) as DomainError;
      expect(error.code).toBe('INPUT_FAILED');
      expect(error.message).toContain('no focused text field');
    });

    it('keeps APPIUM_UNAVAILABLE when Appium is unreachable', async () => {
      const { session } = scripted([new TypeError('fetch failed: ECONNREFUSED')]);
      await expect(session.typeText(UDID, 'x')).rejects.toMatchObject({ code: 'APPIUM_UNAVAILABLE' });
    });
  });
});

describe('AppiumSession.launchApp', () => {
  const done: Reply = { body: { value: null } };
  const BUNDLE = 'com.apple.Preferences';
  const notInstalled: Reply = {
    status: 400,
    body: {
      value: {
        error: 'invalid argument',
        message:
          'Error Domain=FBSOpenApplicationServiceErrorDomain Code=4 "The request to open "com.example.notinstalled" failed." UserInfo={BSErrorCodeDescription=InvalidRequest, NSUnderlyingError={Error Domain=FBSOpenApplicationErrorDomain Code=4 "Application info provider (FBSApplicationLibrary) returned nil for "com.example.notinstalled"" UserInfo={BSErrorCodeDescription=NotFound}}}',
      },
    },
  };

  it('sends mobile: launchApp with the bundle id through execute/sync', async () => {
    const { session, calls } = scripted([opened('s1'), done]);
    await session.launchApp(UDID, BUNDLE);
    expect(calls[1]).toMatchObject({ method: 'POST', url: 'http://127.0.0.1:4723/session/s1/execute/sync' });
    expect(JSON.parse(calls[1]?.body ?? 'null')).toEqual({ script: 'mobile: launchApp', args: [{ bundleId: BUNDLE }] });
  });

  it('turns the not-installed reply into exactly APP_NOT_INSTALLED', async () => {
    const { session } = scripted([opened('s1'), notInstalled]);
    const error = (await session.launchApp(UDID, 'com.example.notinstalled').catch((e: unknown) => e)) as DomainError;
    expect(error.code).toBe('APP_NOT_INSTALLED');
    expect(error.hint).toContain('app_info');
  });

  it('turns any other Appium error into exactly APP_CONTROL_FAILED with the phone hint', async () => {
    const { session } = scripted([
      opened('s1'),
      { status: 500, body: { value: { error: 'unknown error', message: 'The application failed to launch' } } },
    ]);
    const error = (await session.launchApp(UDID, BUNDLE).catch((e: unknown) => e)) as DomainError;
    expect(error.code).toBe('APP_CONTROL_FAILED');
    expect(error.message).toContain('failed to launch');
    expect(error.hint).toBe('Unlock the phone and try again.');
  });

  it('lets APPIUM_UNAVAILABLE through unchanged', async () => {
    const { session } = scripted([new TypeError('fetch failed: ECONNREFUSED')]);
    await expect(session.launchApp(UDID, BUNDLE)).rejects.toMatchObject({ code: 'APPIUM_UNAVAILABLE' });
  });

  it('retries once after a lost session', async () => {
    const { session, calls } = scripted([opened('s1'), done, invalid, opened('s2'), done]);
    await session.launchApp(UDID, BUNDLE);
    await session.launchApp(UDID, BUNDLE);
    expect(calls.map((c) => c.url).slice(2)).toEqual([
      'http://127.0.0.1:4723/session/s1/execute/sync',
      'http://127.0.0.1:4723/session',
      'http://127.0.0.1:4723/session/s2/execute/sync',
    ]);
  });

  it('gives APP_CONTROL_FAILED after a second lost session', async () => {
    const { session } = scripted([opened('s1'), done, invalid, opened('s2'), invalid]);
    await session.launchApp(UDID, BUNDLE);
    await expect(session.launchApp(UDID, BUNDLE)).rejects.toMatchObject({ code: 'APP_CONTROL_FAILED' });
  });
});

describe('AppiumSession.openUrl', () => {
  const done: Reply = { body: { value: null } };
  const noHandler: Reply = {
    status: 500,
    body: {
      value: {
        error: 'unknown error',
        message:
          'Error Domain=LSApplicationWorkspaceErrorDomain Code=115 "(null)" UserInfo={_LSFile=LSDOpenService.mm, _LSLine=282, _LSFunction=-[_LSDOpenClient openURL:fileHandle:options:completionHandler:]}',
      },
    },
  };

  it('sends mobile: deepLink with only the url through execute/sync', async () => {
    const { session, calls } = scripted([opened('s1'), done]);
    await session.openUrl(UDID, 'https://example.com/a?b=1#c');
    expect(calls[1]).toMatchObject({ method: 'POST', url: 'http://127.0.0.1:4723/session/s1/execute/sync' });
    expect(JSON.parse(calls[1]?.body ?? 'null')).toEqual({ script: 'mobile: deepLink', args: [{ url: 'https://example.com/a?b=1#c' }] });
  });

  it('turns the no-handler reply into exactly URL_NOT_HANDLED', async () => {
    const { session } = scripted([opened('s1'), noHandler]);
    const error = (await session.openUrl(UDID, 'nohandler://x').catch((e: unknown) => e)) as DomainError;
    expect(error.code).toBe('URL_NOT_HANDLED');
  });

  it('turns the invalid-input reply into exactly APP_CONTROL_FAILED', async () => {
    const { session } = scripted([
      opened('s1'),
      {
        status: 500,
        body: { value: { error: 'unknown error', message: 'Error Domain=NSOSStatusErrorDomain Code=-50 "invalid input parameters"' } },
      },
    ]);
    const error = (await session.openUrl(UDID, 'not a url').catch((e: unknown) => e)) as DomainError;
    expect(error.code).toBe('APP_CONTROL_FAILED');
    expect(error.message).toContain('invalid input parameters');
    expect(error.hint).toBe('Unlock the phone and try again.');
  });

  it('does not take another LSApplicationWorkspaceErrorDomain code for a missing handler', async () => {
    const { session } = scripted([
      opened('s1'),
      { status: 500, body: { value: { error: 'unknown error', message: 'Error Domain=LSApplicationWorkspaceErrorDomain Code=1 "x"' } } },
    ]);
    await expect(session.openUrl(UDID, 'https://example.com')).rejects.toMatchObject({ code: 'APP_CONTROL_FAILED' });
  });

  it('lets APPIUM_UNAVAILABLE through unchanged', async () => {
    const { session } = scripted([new TypeError('fetch failed: ECONNREFUSED')]);
    await expect(session.openUrl(UDID, 'https://example.com')).rejects.toMatchObject({ code: 'APPIUM_UNAVAILABLE' });
  });

  it('retries once after a lost session', async () => {
    const { session, calls } = scripted([opened('s1'), done, invalid, opened('s2'), done]);
    await session.openUrl(UDID, 'https://example.com');
    await session.openUrl(UDID, 'https://example.com');
    expect(calls.map((c) => c.url).slice(2)).toEqual([
      'http://127.0.0.1:4723/session/s1/execute/sync',
      'http://127.0.0.1:4723/session',
      'http://127.0.0.1:4723/session/s2/execute/sync',
    ]);
  });
});

describe('AppiumSession.terminateApp', () => {
  const BUNDLE = 'com.apple.Preferences';

  it('sends mobile: terminateApp with the bundle id through execute/sync', async () => {
    const { session, calls } = scripted([opened('s1'), { body: { value: true } }]);
    await session.terminateApp(UDID, BUNDLE);
    expect(calls[1]).toMatchObject({ method: 'POST', url: 'http://127.0.0.1:4723/session/s1/execute/sync' });
    expect(JSON.parse(calls[1]?.body ?? 'null')).toEqual({ script: 'mobile: terminateApp', args: [{ bundleId: BUNDLE }] });
  });

  it('resolves when the app was running (reply true)', async () => {
    const { session } = scripted([opened('s1'), { body: { value: true } }]);
    await expect(session.terminateApp(UDID, BUNDLE)).resolves.toBeUndefined();
  });

  it('resolves when the app was not running (reply false)', async () => {
    const { session } = scripted([opened('s1'), { body: { value: false } }]);
    await expect(session.terminateApp(UDID, BUNDLE)).resolves.toBeUndefined();
  });

  it('turns an unknown Appium error into exactly APP_CONTROL_FAILED', async () => {
    const { session } = scripted([
      opened('s1'),
      { status: 500, body: { value: { error: 'unknown error', message: 'Could not terminate the application' } } },
    ]);
    const error = (await session.terminateApp(UDID, BUNDLE).catch((e: unknown) => e)) as DomainError;
    expect(error.code).toBe('APP_CONTROL_FAILED');
    expect(error.message).toContain('Could not terminate');
  });

  it('lets APPIUM_UNAVAILABLE through unchanged', async () => {
    const { session } = scripted([new TypeError('fetch failed: ECONNREFUSED')]);
    await expect(session.terminateApp(UDID, BUNDLE)).rejects.toMatchObject({ code: 'APPIUM_UNAVAILABLE' });
  });
});

describe('AppiumSession.removeApp', () => {
  const BUNDLE = 'dk.bodot.plankfree';

  it('sends mobile: removeApp with the bundle id through execute/sync', async () => {
    const { session, calls } = scripted([opened('s1'), { body: { value: true } }]);
    await session.removeApp(UDID, BUNDLE);
    expect(calls[1]).toMatchObject({ method: 'POST', url: 'http://127.0.0.1:4723/session/s1/execute/sync' });
    expect(JSON.parse(calls[1]?.body ?? 'null')).toEqual({ script: 'mobile: removeApp', args: [{ bundleId: BUNDLE }] });
  });

  it('resolves on the reply the phone gives for a removal (true)', async () => {
    const { session } = scripted([opened('s1'), { body: { value: true } }]);
    await expect(session.removeApp(UDID, BUNDLE)).resolves.toBeUndefined();
  });

  it('resolves on the same reply for an app that is not installed, as the probe recorded', async () => {
    const { session } = scripted([opened('s1'), { body: { value: true } }]);
    await expect(session.removeApp(UDID, 'com.example.emulatormcp.notinstalled')).resolves.toBeUndefined();
  });

  it('turns an unknown Appium error into exactly APP_CONTROL_FAILED', async () => {
    const { session } = scripted([
      opened('s1'),
      { status: 500, body: { value: { error: 'unknown error', message: 'Could not remove the application' } } },
    ]);
    const error = (await session.removeApp(UDID, BUNDLE).catch((e: unknown) => e)) as DomainError;
    expect(error.code).toBe('APP_CONTROL_FAILED');
    expect(error.message).toContain('Could not remove');
  });

  it('keeps the invalid-argument reply for a missing bundle id as APP_CONTROL_FAILED', async () => {
    const { session } = scripted([
      opened('s1'),
      { status: 400, body: { value: { error: 'invalid argument', message: 'The following required parameter is missing: ["bundleId"]' } } },
    ]);
    await expect(session.removeApp(UDID, BUNDLE)).rejects.toMatchObject({ code: 'APP_CONTROL_FAILED' });
  });

  it('lets APPIUM_UNAVAILABLE through unchanged', async () => {
    const { session } = scripted([new TypeError('fetch failed: ECONNREFUSED')]);
    await expect(session.removeApp(UDID, BUNDLE)).rejects.toMatchObject({ code: 'APPIUM_UNAVAILABLE' });
  });

  it('opens a new session once when the cached one is gone, then removes the app', async () => {
    const { session, calls } = scripted([opened('s1'), { body: { value: true } }, invalid, opened('s2'), { body: { value: true } }]);
    await session.removeApp(UDID, BUNDLE);
    await session.removeApp(UDID, BUNDLE);
    expect(calls.map((c) => c.url)).toEqual([
      'http://127.0.0.1:4723/session',
      'http://127.0.0.1:4723/session/s1/execute/sync',
      'http://127.0.0.1:4723/session/s1/execute/sync',
      'http://127.0.0.1:4723/session',
      'http://127.0.0.1:4723/session/s2/execute/sync',
    ]);
  });
});

describe('AppiumSession.appDetails', () => {
  const BUNDLE = 'com.apple.Preferences';
  const apps = (map: Record<string, unknown>): Reply => ({ body: { value: map } });
  const recorded = (name: string): Reply =>
    ({ body: JSON.parse(readFileSync(new URL(`./__fixtures__/list-apps.${name}.json`, import.meta.url), 'utf8')) as unknown });
  const settingsEntry = (
    JSON.parse(readFileSync(new URL('./__fixtures__/list-apps.system.json', import.meta.url), 'utf8')) as {
      value: Record<string, Record<string, unknown>>;
    }
  ).value[BUNDLE] ?? {};
  const OSMAND = 'net.osmand.maps';
  const sentScript = (calls: { body?: string }[], index: number): unknown => JSON.parse(calls[index]?.body ?? 'null');

  it('lists user apps first and reads the version of an app found there', async () => {
    const { session, calls } = scripted([opened('s1'), recorded('user')]);
    expect(await session.appDetails(UDID, OSMAND)).toStrictEqual({ versionName: '5.4.3' });
    expect(calls).toHaveLength(2);
    expect(calls[1]).toMatchObject({ method: 'POST', url: 'http://127.0.0.1:4723/session/s1/execute/sync' });
    expect(sentScript(calls, 1)).toEqual({ script: 'mobile: listApps', args: [{ applicationType: 'User' }] });
  });

  it('falls back to system apps when the id is not a user app', async () => {
    const { session, calls } = scripted([opened('s1'), apps({}), recorded('system')]);
    expect(await session.appDetails(UDID, BUNDLE)).toStrictEqual({ versionName: '1' });
    expect(sentScript(calls, 2)).toEqual({ script: 'mobile: listApps', args: [{ applicationType: 'System' }] });
  });

  it('returns an empty object, not undefined, for an installed app with no version string', async () => {
    const withoutVersion: Record<string, unknown> = { ...settingsEntry };
    delete withoutVersion['CFBundleShortVersionString'];
    const { session } = scripted([opened('s1'), apps({ [BUNDLE]: withoutVersion })]);
    expect(await session.appDetails(UDID, BUNDLE)).toStrictEqual({});
  });

  it('returns undefined when neither list holds the id', async () => {
    const { session } = scripted([opened('s1'), apps({ 'com.other.app': settingsEntry }), apps({})]);
    expect(await session.appDetails(UDID, 'com.example.notinstalled')).toBeUndefined();
  });

  it('does not return the raw dictionary', async () => {
    const { session } = scripted([opened('s1'), apps({ [BUNDLE]: { ...settingsEntry, SdkKey: 'secret' } })]);
    expect(JSON.stringify(await session.appDetails(UDID, BUNDLE))).not.toContain('secret');
  });

  it('turns a failed reply into exactly APP_CONTROL_FAILED and never into undefined', async () => {
    const { session } = scripted([
      opened('s1'),
      { status: 500, body: { value: { error: 'unknown error', message: 'Could not list applications' } } },
    ]);
    const error = (await session.appDetails(UDID, BUNDLE).catch((e: unknown) => e)) as DomainError;
    expect(error.code).toBe('APP_CONTROL_FAILED');
    expect(error.message).toContain('Could not list');
  });

  it('turns a reply that is not an object into APP_CONTROL_FAILED', async () => {
    const { session } = scripted([opened('s1'), { body: { value: null } }]);
    await expect(session.appDetails(UDID, BUNDLE)).rejects.toMatchObject({ code: 'APP_CONTROL_FAILED' });
  });

  it('lets APPIUM_UNAVAILABLE through unchanged', async () => {
    const { session } = scripted([new TypeError('fetch failed: ECONNREFUSED')]);
    await expect(session.appDetails(UDID, BUNDLE)).rejects.toMatchObject({ code: 'APPIUM_UNAVAILABLE' });
  });
});

describe('AppiumSession.userAppIds', () => {
  const apps = (map: Record<string, unknown>): Reply => ({ body: { value: map } });

  it('lists the user apps and returns their bundle ids', async () => {
    const { session, calls } = scripted([opened('s1'), apps({ 'net.osmand.maps': {}, 'ph.telegra.Telegraph': {} })]);
    expect(await session.userAppIds(UDID)).toEqual(['net.osmand.maps', 'ph.telegra.Telegraph']);
    expect(calls[1]).toMatchObject({ method: 'POST', url: 'http://127.0.0.1:4723/session/s1/execute/sync' });
    expect(JSON.parse(calls[1]?.body ?? 'null')).toEqual({ script: 'mobile: listApps', args: [{ applicationType: 'User' }] });
  });

  it('gives APP_CONTROL_FAILED when Appium returns no app list', async () => {
    const { session } = scripted([opened('s1'), { body: { value: null } }]);
    await expect(session.userAppIds(UDID)).rejects.toMatchObject({ code: 'APP_CONTROL_FAILED' });
  });

  it('keeps APPIUM_UNAVAILABLE as it is', async () => {
    const { session } = scripted([new Error('connect ECONNREFUSED')]);
    await expect(session.userAppIds(UDID)).rejects.toMatchObject({ code: 'APPIUM_UNAVAILABLE' });
  });
});

describe('AppiumSession.openUrl for the App Store page (horizon 40 probe, case A1)', () => {
  it('sends exactly the recorded request: POST execute/sync with mobile: deepLink and only the itms-apps url', async () => {
    const { session, calls } = scripted([opened('s1'), { body: { value: null } }]);
    await session.openUrl(UDID, 'itms-apps://apps.apple.com/app/id6753717048');
    expect(calls[1]).toMatchObject({ method: 'POST', url: 'http://127.0.0.1:4723/session/s1/execute/sync' });
    expect(JSON.parse(calls[1]?.body ?? 'null')).toEqual({
      script: 'mobile: deepLink',
      args: [{ url: 'itms-apps://apps.apple.com/app/id6753717048' }],
    });
  });
});
