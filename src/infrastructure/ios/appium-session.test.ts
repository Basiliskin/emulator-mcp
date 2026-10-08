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
