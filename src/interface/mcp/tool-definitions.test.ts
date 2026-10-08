import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import type { DeviceDto } from '../../application/device-dto.js';
import type { AppInfo } from '../../application/get-app-info.js';
import { AppId } from '../../domain/app/app-id.js';
import { ConnectDevice } from '../../application/connect-device.js';
import { HOST_RULE } from '../../domain/device/remote-host.js';
import { PORT_RULE } from '../../domain/device/remote-port.js';
import { DomainError } from '../../domain/shared/errors.js';
import { SELECTOR_RULE } from '../../domain/ui/selector.js';
import { URL_RULE } from '../../domain/url/url.js';
import { appTools } from './app-tools.js';
import { connectTools } from './connect-tools.js';
import { deviceTools } from './device-tools.js';
import { dumpTools } from './dump-tools.js';
import { elementTools } from './element-tools.js';
import { gestureTools } from './gesture-tools.js';
import { SERVER_INSTRUCTIONS } from './server-instructions.js';
import { permissionTools } from './permission-tools.js';
import { secretTools } from './secret-tools.js';
import { screenInfoTools } from './screen-info-tools.js';
import { screenTools } from './screen-tools.js';
import { textTools } from './text-tools.js';
import { ToolOutputWithPng, type ToolDefinition } from './tool-definition.js';
import { uiTools } from './ui-tools.js';
import { urlTools } from './url-tools.js';
import { waitTools } from './wait-tools.js';

const device: DeviceDto = { id: 'Pixel_9', platform: 'android', name: 'Pixel_9', state: 'booted', type: 'emulator' };

function realDefinitions() {
  const listDevices = { execute: vi.fn(() => Promise.resolve({ devices: [device] })) };
  const bootDevice = { execute: vi.fn(() => Promise.resolve({ device })) };
  const getDeviceStatus = { execute: vi.fn(() => Promise.resolve({ device })) };
  const shutdownDevice = { execute: vi.fn(() => Promise.resolve({ device })) };
  const getAppInfo = { execute: vi.fn(() => Promise.resolve<{ app: AppInfo }>({ app: { id: 'com.example.app', installed: true, versionCode: 1 } })) };
  const launchApp = { execute: vi.fn(() => Promise.resolve({ app: { id: 'com.example.app' } })) };
  const terminateApp = { execute: vi.fn(() => Promise.resolve({ app: { id: 'com.example.app' } })) };
  const installApp = { execute: vi.fn((input: { device: string; path: string }) => Promise.resolve({ app: { file: input.path } })) };
  const installAppFromStore = { execute: vi.fn(() => Promise.resolve({ app: { id: AppId.parse('com.example.app') } })) };
  const clearAppData = { execute: vi.fn(() => Promise.resolve({ app: { id: 'com.example.app' } })) };
  const uninstallApp = { execute: vi.fn(() => Promise.resolve({ app: { id: 'com.example.app' } })) };
  const pressKey = { execute: vi.fn((input: { device: string; key: string }) => Promise.resolve({ key: input.key })) };
  const setPermission = {
    execute: vi.fn((input: { device: string; appId: string; permission: string; action: string }) =>
      Promise.resolve({ app: { id: input.appId }, permission: input.permission, action: input.action }),
    ),
  };
  const typeText = { execute: vi.fn((input: { device: string; text: string }) => Promise.resolve({ text: input.text })) };
  const takeScreenshot = { execute: vi.fn(() => Promise.resolve({ screenshot: { path: '/artifacts/shot.png', sizeBytes: 3, shownSize: { width: 3, height: 4 }, screenSize: { width: 3, height: 4 } }, png: new Uint8Array([1, 2, 3]) })) };
  const tap = { execute: vi.fn(() => Promise.resolve({ imagePoint: { x: 1, y: 2 }, screenPoint: { x: 3, y: 4 } })) };
  const swipe = { execute: vi.fn(() => Promise.resolve({ from: { x: 1, y: 2 }, to: { x: 3, y: 4 }, durationMs: 300 })) };
  const dumpUi = { execute: vi.fn(() => Promise.resolve({ screenSize: { width: 1, height: 2 }, elements: [] })) };
  const tapElement = {
    execute: vi.fn(() =>
      Promise.resolve({ element: { bounds: { left: 0, top: 1, right: 2, bottom: 3 }, text: 'Tap me', type: 'android.widget.Button', id: '' }, screenPoint: { x: 1, y: 2 } }),
    ),
  };
  const openUrl = { execute: vi.fn((input: { device: string; url: string }) => Promise.resolve({ url: input.url })) };
  const waitForScreenChange = { execute: vi.fn(() => Promise.resolve({ changed: false, waited_ms: 10_000 })) };
  const getScreenInfo = { execute: vi.fn(() => Promise.resolve({ package: 'com.example.testapp', activity: 'com.example.testapp.MainActivity', screen_signal: 'ab12' })) };
  const typeSecret = { execute: vi.fn(() => Promise.resolve({ ok: true as const, length: 12 })) };
  const connectDevice = { execute: vi.fn((input: { host: string; port: number | string }) => Promise.resolve({ device: { ...device, id: `${input.host}:${input.port}`, remote: true as const } })) };
  const definitions = [
    ...deviceTools({ listDevices, bootDevice, getDeviceStatus, shutdownDevice }),
    ...appTools({ getAppInfo, launchApp, terminateApp, installApp, installAppFromStore, clearAppData, uninstallApp }),
    ...uiTools({ pressKey }),
    ...permissionTools({ setPermission }),
    ...textTools({ typeText }),
    ...screenTools({ takeScreenshot }),
    ...gestureTools({ tap, swipe }),
    ...dumpTools({ dumpUi }),
    ...elementTools({ tapElement }),
    ...urlTools({ openUrl }),
    ...waitTools({ waitForScreenChange }),
    ...screenInfoTools({ getScreenInfo }),
    ...secretTools({ typeSecret }),
    ...connectTools({ connectDevice }),
  ];
  return { definitions, bootDevice, getAppInfo, installApp, openUrl, pressKey, setPermission, tapElement, typeText, typeSecret, waitForScreenChange, getScreenInfo, connectDevice };
}

function byName(definitions: ToolDefinition[], name: string): ToolDefinition {
  const found = definitions.find((candidate) => candidate.name === name);
  if (!found) throw new Error(`no definition named ${name}`);
  return found;
}

function requiredArguments(definition: ToolDefinition): string[] {
  const properties = z.toJSONSchema(z.object(definition.inputShape)).required ?? [];
  return [...properties];
}

describe('Server instructions', () => {
  it('stay within 1810 characters', () => {
    expect(SERVER_INSTRUCTIONS.length).toBeLessThanOrEqual(1810);
  });

  it('mention only registered Tools', () => {
    const registered = new Set(realDefinitions().definitions.map((definition) => definition.name));
    const mentioned = (SERVER_INSTRUCTIONS.match(/\b(?:device|app|ui|screen)_[a-z_]+\b|\b(?:open_url|set_permission)\b/g) ?? []).filter((name) => name !== 'screen_signal');
    expect(mentioned.length).toBeGreaterThan(0);
    for (const name of mentioned) expect(registered.has(name), name).toBe(true);
    expect(SERVER_INSTRUCTIONS).not.toContain('device_demo_mode');
  });

  it('lists screen_info and screen_wait_for_change among the Tools an iPhone supports', () => {
    expect(SERVER_INSTRUCTIONS).toContain('An iPhone supports screen_screenshot, screen_info, screen_wait_for_change, ui_dump, ui_tap, ui_tap_element, ui_swipe, ui_type, ui_type_secret, app_info, app_launch, app_terminate, app_uninstall, app_install_from_store, open_url and ui_press_key (home, volume_up, volume_down)');
  });

  it('tells the agent a Physical Device is refused and not to retry', () => {
    expect(SERVER_INSTRUCTIONS).toContain('UNSUPPORTED_ON_PHYSICAL_DEVICE');
    expect(SERVER_INSTRUCTIONS).toContain('do not retry');
  });

  it('tells the agent to use the totp kind for a configured one-time-code field', () => {
    expect(SERVER_INSTRUCTIONS).toContain('`totp` for a configured code field');
  });

  it('tells the agent never to confirm money or message-sending actions on an iPhone and to uninstall only a named app', () => {
    expect(SERVER_INSTRUCTIONS).toContain('never confirm a purchase, subscription, send, post, call or delete: stop, hand over');
    expect(SERVER_INSTRUCTIONS).toContain('Uninstall only an app the person named');
  });

  it('describes the free App Store install and the way back on an iPhone', () => {
    expect(SERVER_INSTRUCTIONS).toContain('app_install_from_store; the person confirms on the phone; no password typed');
    expect(SERVER_INSTRUCTIONS).toContain('ui_tap_element id BackButton, else a fast 150 ms swipe from x=4; slow swipes do nothing');
  });

  it('tells the agent to take no screenshot or ui_dump between typing a Secret and the sign-in tap, and when to hand over', () => {
    expect(SERVER_INSTRUCTIONS).toContain('no screenshot or ui_dump between typing and the sign-in tap');
    expect(SERVER_INSTRUCTIONS).toContain('Hand over: Google sign-in, SMS or email codes, payment, no Secret.');
    expect(SERVER_INSTRUCTIONS).toContain('the Secret the person set in the server env');
  });

  it('name ui_type_secret exactly once', () => {
    expect(SERVER_INSTRUCTIONS.match(/ui_type_secret/g)).toHaveLength(1);
  });
});

describe('App dataset skill', () => {
  const skill = readFileSync(new URL('../../../skills/app-dataset/SKILL.md', import.meta.url), 'utf8');

  it('mentions only registered Tools', () => {
    const registered = new Set(realDefinitions().definitions.map((definition) => definition.name));
    const notTools = new Set(['screen_signal', 'screen_width', 'screen_height', 'app_id', 'device_demo_mode', 'app_switch', 'volume_up', 'volume_down']);
    const mentioned = [...skill.matchAll(/`((?:device|app|ui|screen)_[a-z_]+|open_url|set_permission)`/g)].map((match) => match[1]!).filter((name) => !notTools.has(name));
    for (const name of mentioned) expect(registered.has(name), name).toBe(true);
    expect(mentioned).toContain('ui_type_secret');
  });

  it('keeps the Secret naming rule and the screenshot rule', () => {
    expect(skill).toContain('APP_USER_COM_EXAMPLE_APP');
    expect(skill).toContain('APP_PASS_COM_EXAMPLE_APP');
    expect(skill).toMatch(/no `screen_screenshot` between/i);
  });
});

describe('Tool definitions', () => {
  it('lists the twenty-four Tools in the order agents see them', () => {
    expect(realDefinitions().definitions.map((definition) => definition.name)).toEqual([
      'device_list',
      'device_boot',
      'device_status',
      'device_shutdown',
      'app_info',
      'app_launch',
      'app_terminate',
      'app_install',
      'app_install_from_store',
      'app_clear_data',
      'app_uninstall',
      'ui_press_key',
      'set_permission',
      'ui_type',
      'screen_screenshot',
      'ui_tap',
      'ui_swipe',
      'ui_dump',
      'ui_tap_element',
      'open_url',
      'screen_wait_for_change',
      'screen_info',
      'ui_type_secret',
      'device_connect',
    ]);
  });

  it('requires no argument for device_list, device for the lifecycle Tools, and device and appId for the app Tools', () => {
    const { definitions } = realDefinitions();
    expect(requiredArguments(byName(definitions, 'device_list'))).toEqual([]);
    for (const name of ['device_boot', 'device_status', 'device_shutdown']) {
      expect(requiredArguments(byName(definitions, name))).toEqual(['device']);
    }
    for (const name of ['app_info', 'app_launch', 'app_terminate', 'app_clear_data', 'app_uninstall']) {
      expect(requiredArguments(byName(definitions, name))).toEqual(['device', 'appId']);
    }
    expect(requiredArguments(byName(definitions, 'app_install'))).toEqual(['device', 'path']);
    expect(requiredArguments(byName(definitions, 'app_install_from_store'))).toEqual(['device', 'app']);
    expect(requiredArguments(byName(definitions, 'ui_press_key'))).toEqual(['device', 'key']);
    expect(requiredArguments(byName(definitions, 'set_permission'))).toEqual(['device', 'appId', 'permission', 'action']);
    expect(requiredArguments(byName(definitions, 'ui_type'))).toEqual(['device', 'text']);
    expect(requiredArguments(byName(definitions, 'ui_type_secret'))).toEqual(['device', 'app_id', 'kind']);
    expect(requiredArguments(byName(definitions, 'device_connect'))).toEqual(['host', 'port']);
    expect(requiredArguments(byName(definitions, 'screen_screenshot'))).toEqual(['device']);
    expect(requiredArguments(byName(definitions, 'ui_dump'))).toEqual(['device']);
    expect(requiredArguments(byName(definitions, 'ui_tap_element'))).toEqual(['device']);
    expect(requiredArguments(byName(definitions, 'open_url'))).toEqual(['device', 'url']);
    expect(requiredArguments(byName(definitions, 'screen_wait_for_change'))).toEqual(['device']);
    expect(requiredArguments(byName(definitions, 'screen_info'))).toEqual(['device']);
    expect(requiredArguments(byName(definitions, 'ui_tap'))).toEqual(['device', 'x', 'y', 'image_width', 'image_height', 'screen_width', 'screen_height']);
    expect(requiredArguments(byName(definitions, 'ui_swipe'))).toEqual([
      'device', 'start_x', 'start_y', 'end_x', 'end_y', 'image_width', 'image_height', 'screen_width', 'screen_height',
    ]);
  });

  it.each([
    ['device_list', ['adb serial', 'AVD name', 'stays the same across boot', 'Physical Device', 'UDID', 'do not accept a Physical Device yet']],
    ['device_boot', ['120 s', 'a second emulator', 'booted device', 'UNSUPPORTED_ON_PHYSICAL_DEVICE']],
    ['device_status', ['adb reports the device', 'only device_boot waits', 'Physical Device', 'not unlocked']],
    ['device_shutdown', ['already shut down', '`shutdown`', 'UNSUPPORTED_ON_PHYSICAL_DEVICE']],
    ['app_info', ['installed: false', 'versionCode', 'versionName', 'not returned', 'DEVICE_NOT_BOOTED', 'device_boot', 'iPhone', 'bundle id', 'display name', 'icon', 'APPIUM_UNAVAILABLE', 'APP_CONTROL_FAILED']],
    ['app_launch', ['APP_NOT_INSTALLED', 'DEVICE_NOT_BOOTED', 'device_boot', 'iPhone', 'bundle id', 'APPIUM_UNAVAILABLE', 'APP_CONTROL_FAILED']],
    ['app_terminate', ['not installed', 'DEVICE_NOT_BOOTED', 'device_boot', 'iPhone', 'bundle id', 'APPIUM_UNAVAILABLE', 'APP_CONTROL_FAILED']],
    ['app_install_from_store', ['free app', 'iPhone', 'BEFORE calling', 'confirm the install on the phone', 'never types a password', 'never taps a price or Buy', 'Free apps only', 'priced', 'app_install with an .apk', 'APP_INSTALL_FAILED', 'COMMAND_TIMEOUT', 'APPIUM_UNAVAILABLE', 'app_info']],
    ['app_clear_data', ['leaves the app installed', 'APP_NOT_INSTALLED', 'DEVICE_NOT_BOOTED', 'device_boot', 'UNSUPPORTED_ON_PHYSICAL_DEVICE']],
    ['app_uninstall', ['Uninstalls an installed app', 'iPhone', 'bundle id', 'permanently deletes', 'only a bundle id the user named', 'does not prove', 'protected iPhone app was not tried', 'APP_NOT_INSTALLED', 'APPIUM_UNAVAILABLE', 'APP_CONTROL_FAILED', 'app_info', 'DEVICE_NOT_BOOTED', 'device_boot']],
    ['ui_press_key', ['back', 'home', 'enter', 'delete', 'app_switch', 'power', 'volume_up', 'volume_down', 'Booted', 'INVALID_ARGUMENT', 'an iPhone accepts only home, volume_up and volume_down', 'UNSUPPORTED_ON_PHYSICAL_DEVICE', 'INPUT_FAILED', 'APPIUM_UNAVAILABLE']],
    ['set_permission', ['APP_NOT_INSTALLED', 'DEVICE_NOT_BOOTED', 'device_boot', 'INVALID_ARGUMENT', 'grant', 'revoke', 'accepted', 'UNSUPPORTED_ON_PHYSICAL_DEVICE']],
    ['ui_type', ['INVALID_ARGUMENT', 'DEVICE_NOT_BOOTED', 'device_boot', 'focused', 'accepted', 'iPhone', 'at the cursor', 'accented and CJK', 'INPUT_FAILED', 'APPIUM_UNAVAILABLE']],
    ['ui_type_secret', ['never the value', 'APP_PASS_', 'APP_USER_', 'APP_TOTP_', 'totp', 'foreground', 'focused', 'process list', 'SECRET_NOT_SET', 'WRONG_FOREGROUND_APP', 'FIELD_NOT_READY', 'DEVICE_NOT_BOOTED', 'device_boot']],
    ['device_connect', [HOST_RULE, PORT_RULE, 'explicitly', 'screen, UI and app Tools', 'device_boot and device_shutdown do not apply', 'DEVICE_NOT_MANAGED', 'cannot connect an iPhone', 'DEVICE_UNREACHABLE', 'INVALID_ARGUMENT']],
    ['screen_screenshot', ['PNG', 'path', 'sizeBytes', 'SCREENSHOT_FAILED', 'DEVICE_NOT_BOOTED', 'device_boot', 'file write', 'emulator-mcp/screenshots', 'inline', 'image/png', 'max_width', 'shownSize', 'screenSize']],
    ['ui_tap', ['screen_screenshot', 'shownSize', 'screenSize', 'image_width', 'screen_width', 'accepted', 'new screenshot', 'INVALID_ARGUMENT', 'DEVICE_NOT_FOUND', 'DEVICE_NOT_BOOTED', 'device_boot', 'COMMAND_TIMEOUT', 'COMMAND_FAILED', 'ADB_NOT_FOUND', 'iPhone', 'points', 'ui_dump']],
    ['ui_swipe', ['screen_screenshot', 'shownSize', 'screenSize', 'start_x', 'end_y', 'duration_ms', '300', '5000', 'accepted', 'new screenshot', 'INVALID_ARGUMENT', 'DEVICE_NOT_FOUND', 'DEVICE_NOT_BOOTED', 'device_boot', 'COMMAND_TIMEOUT', 'COMMAND_FAILED', 'ADB_NOT_FOUND', 'iPhone', 'points', 'ui_dump']],
    ['ui_dump', ['screenSize', 'elements', 'bounds', 'real screen pixels', 'points', 'iPhone', 'APPIUM_UNAVAILABLE', 'ui_tap', 'image_width', 'UI_DUMP_FAILED', 'DEVICE_NOT_FOUND', 'DEVICE_NOT_BOOTED', 'device_boot', 'COMMAND_TIMEOUT']],
    ['ui_tap_element', ['ui_dump', 'ui_tap for a tap by coordinates', 'ELEMENT_NOT_FOUND', 'ELEMENT_NOT_UNIQUE', 'nothing is tapped', 'neither scrolls nor waits', SELECTOR_RULE, 'INVALID_ARGUMENT', 'DEVICE_NOT_FOUND', 'DEVICE_NOT_BOOTED', 'device_boot']],
    ['open_url', [URL_RULE, 'iPhone', 'UDID', 'accepted the URL', 'not that a page loaded', 'default browser', 'tel:', 'mailto:', 'APPIUM_UNAVAILABLE', 'APP_CONTROL_FAILED', 'URL_NOT_HANDLED', 'INVALID_ARGUMENT', 'DEVICE_NOT_FOUND', 'DEVICE_NOT_BOOTED', 'device_boot', 'screen_screenshot']],
    ['screen_info', ['package', 'activity', 'screen_signal', 'null', 'not an error', 'screen_wait_for_change', 'iPhone', 'bundle id', 'status bar', 'APPIUM_UNAVAILABLE', 'DEVICE_NOT_FOUND', 'DEVICE_NOT_BOOTED', 'UI_DUMP_FAILED', 'device_boot']],
    ['screen_wait_for_change', ['changed', 'false', 'not an error', 'overshoot', 'open_url', 'timeout_ms', 'poll_interval_ms', 'cancelled', 'iPhone', '8 to 9 s', 'status bar', 'APPIUM_UNAVAILABLE', 'DEVICE_NOT_BOOTED', 'device_boot']],
    ['app_install', ['.apk', 'absolute', 'APP_INSTALL_FAILED', 'INVALID_ARGUMENT', 'DEVICE_NOT_BOOTED', 'device_boot', 'UNSUPPORTED_ON_PHYSICAL_DEVICE']],
  ])('describes %s with its key phrases', (name, phrases) => {
    const description = byName(realDefinitions().definitions, name).description;
    for (const phrase of phrases) expect(description).toContain(phrase);
  });

  it('passes the cancellation signal to device_boot only through its context', async () => {
    const { definitions, bootDevice } = realDefinitions();
    const controller = new AbortController();
    await byName(definitions, 'device_boot').run({ device: 'Pixel_9' }, { signal: controller.signal });
    expect(bootDevice.execute).toHaveBeenCalledWith({ device: 'Pixel_9' }, { signal: controller.signal });
  });

  it('hands an app Tool its device and appId', async () => {
    const { definitions, getAppInfo } = realDefinitions();
    await byName(definitions, 'app_info').run({ device: 'Pixel_9', appId: 'com.example.app' }, { signal: undefined });
    expect(getAppInfo.execute).toHaveBeenCalledWith({ device: 'Pixel_9', appId: 'com.example.app' });
  });

  it('returns the app_info result unchanged for an installed app, one without a version name, and a missing one', async () => {
    const { definitions, getAppInfo } = realDefinitions();
    const run = () => byName(definitions, 'app_info').run({ device: 'Pixel_9', appId: 'com.example.app' }, { signal: undefined });
    expect(await run()).toStrictEqual({ app: { id: 'com.example.app', installed: true, versionCode: 1 } });
    getAppInfo.execute.mockResolvedValueOnce({ app: { id: 'com.example.app', installed: true, versionCode: 36, versionName: '16' } });
    expect(await run()).toStrictEqual({ app: { id: 'com.example.app', installed: true, versionCode: 36, versionName: '16' } });
    getAppInfo.execute.mockResolvedValueOnce({ app: { id: 'com.example.app', installed: false } });
    expect(await run()).toStrictEqual({ app: { id: 'com.example.app', installed: false } });
  });

  it('hands app_install its device and path', async () => {
    const { definitions, installApp } = realDefinitions();
    await byName(definitions, 'app_install').run({ device: 'Pixel_9', path: 'app.zip' }, { signal: undefined });
    expect(installApp.execute).toHaveBeenCalledWith({ device: 'Pixel_9', path: 'app.zip' });
  });

  it('hands ui_press_key its device and key', async () => {
    const { definitions, pressKey } = realDefinitions();
    const result = await byName(definitions, 'ui_press_key').run({ device: 'Pixel_9', key: 'home' }, { signal: undefined });
    expect(pressKey.execute).toHaveBeenCalledWith({ device: 'Pixel_9', key: 'home' });
    expect(result).toEqual({ key: 'home' });
  });

  it('hands set_permission its device, appId, permission and action', async () => {
    const { definitions, setPermission } = realDefinitions();
    const input = { device: 'Pixel_9', appId: 'com.example.app', permission: 'android.permission.CAMERA', action: 'grant' };
    const result = await byName(definitions, 'set_permission').run(input, { signal: undefined });
    expect(setPermission.execute).toHaveBeenCalledWith(input);
    expect(result).toEqual({ app: { id: 'com.example.app' }, permission: 'android.permission.CAMERA', action: 'grant' });
  });

  it('hands open_url its device and url', async () => {
    const { definitions, openUrl } = realDefinitions();
    const result = await byName(definitions, 'open_url').run({ device: 'Pixel_9', url: 'https://example.com/' }, { signal: undefined });
    expect(openUrl.execute).toHaveBeenCalledWith({ device: 'Pixel_9', url: 'https://example.com/' });
    expect(result).toEqual({ url: 'https://example.com/' });
  });

  it('hands ui_type its device and text', async () => {
    const { definitions, typeText } = realDefinitions();
    const result = await byName(definitions, 'ui_type').run({ device: 'Pixel_9', text: 'user@example.com' }, { signal: undefined });
    expect(typeText.execute).toHaveBeenCalledWith({ device: 'Pixel_9', text: 'user@example.com' });
    expect(result).toEqual({ text: 'user@example.com' });
  });

  it('hands ui_type_secret its device, app_id and kind and returns only ok and length', async () => {
    const { definitions, typeSecret } = realDefinitions();
    const result = await byName(definitions, 'ui_type_secret').run({ device: 'Pixel_9', app_id: 'com.example.app', kind: 'password' }, { signal: undefined });
    expect(typeSecret.execute).toHaveBeenCalledWith({ device: 'Pixel_9', appId: 'com.example.app', kind: 'password' });
    expect(result).toStrictEqual({ ok: true, length: 12 });
  });

  it('rejects an unknown kind for ui_type_secret before any use case runs', () => {
    const { definitions, typeSecret } = realDefinitions();
    expect(() => byName(definitions, 'ui_type_secret').run({ device: 'Pixel_9', app_id: 'com.example.app', kind: 'token' }, { signal: undefined })).toThrow();
    expect(typeSecret.execute).not.toHaveBeenCalled();
  });

  it('hands screen_screenshot its device and optional max_width', async () => {
    const shown = { width: 3, height: 4 };
    const sizes = { shownSize: shown, screenSize: { width: 6, height: 8 } };
    const takeScreenshot = {
      execute: vi.fn(() => Promise.resolve({ screenshot: { path: '/artifacts/shot.png', sizeBytes: 3, ...sizes }, png: new Uint8Array([1, 2, 3]) })),
    };
    const definition = byName(screenTools({ takeScreenshot }), 'screen_screenshot');
    const result = await definition.run({ device: 'Pixel_9' }, { signal: undefined });
    expect(takeScreenshot.execute).toHaveBeenCalledWith({ device: 'Pixel_9', maxWidth: undefined });
    expect(result).toBeInstanceOf(ToolOutputWithPng);
    const output = result as ToolOutputWithPng;
    expect(output.data).toEqual({ screenshot: { path: '/artifacts/shot.png', sizeBytes: 3, ...sizes } });
    expect(output.png).toEqual(new Uint8Array([1, 2, 3]));

    await definition.run({ device: 'Pixel_9', max_width: 540 }, { signal: undefined });
    expect(takeScreenshot.execute).toHaveBeenLastCalledWith({ device: 'Pixel_9', maxWidth: 540 });
  });

  it('declares max_width as an optional number for screen_screenshot', () => {
    const schema = z.toJSONSchema(z.object(byName(realDefinitions().definitions, 'screen_screenshot').inputShape)) as {
      properties: Record<string, { type: string }>;
    };
    expect(schema.properties['max_width']?.type).toBe('number');
  });

  it('hands ui_tap each argument under its own field', async () => {
    const tap = { execute: vi.fn(() => Promise.resolve({ imagePoint: { x: 1, y: 2 }, screenPoint: { x: 3, y: 4 } })) };
    const swipe = { execute: vi.fn() };
    const result = await byName(gestureTools({ tap, swipe }), 'ui_tap').run(
      { device: 'Pixel_9', x: 11, y: 12, image_width: 13, image_height: 14, screen_width: 15, screen_height: 16 },
      { signal: undefined },
    );
    expect(tap.execute).toHaveBeenCalledWith({ device: 'Pixel_9', x: 11, y: 12, imageWidth: 13, imageHeight: 14, screenWidth: 15, screenHeight: 16 });
    expect(result).toEqual({ imagePoint: { x: 1, y: 2 }, screenPoint: { x: 3, y: 4 } });
  });

  it('hands ui_tap_element only the Selector fields it was given', async () => {
    const { definitions, tapElement } = realDefinitions();
    const definition = byName(definitions, 'ui_tap_element');
    const answer = await tapElement.execute();

    const textOnly = await definition.run({ device: 'Pixel_9', text: 'Tap me' }, { signal: undefined });
    expect(tapElement.execute).toHaveBeenLastCalledWith({ device: 'Pixel_9', text: 'Tap me', id: undefined });
    expect(textOnly).toEqual(answer);

    await definition.run({ device: 'Pixel_9', id: 'android:id/title' }, { signal: undefined });
    expect(tapElement.execute).toHaveBeenLastCalledWith({ device: 'Pixel_9', text: undefined, id: 'android:id/title' });

    await definition.run({ device: 'Pixel_9', text: 'Notifications', id: 'android:id/title' }, { signal: undefined });
    expect(tapElement.execute).toHaveBeenLastCalledWith({ device: 'Pixel_9', text: 'Notifications', id: 'android:id/title' });
    expect(tapElement.execute).toHaveBeenCalledTimes(4);
  });

  it('hands device_connect its host and port and returns the Device', async () => {
    const { definitions, connectDevice } = realDefinitions();
    const result = await byName(definitions, 'device_connect').run({ host: 'emu.example.com', port: 5555 }, { signal: undefined });
    expect(connectDevice.execute).toHaveBeenCalledWith({ host: 'emu.example.com', port: 5555 });
    expect(result).toMatchObject({ device: { id: 'emu.example.com:5555', remote: true } });
  });

  it('rejects a device_connect call without a host', () => {
    const { definitions, connectDevice } = realDefinitions();
    expect(() => byName(definitions, 'device_connect').run({ port: 5555 }, { signal: undefined })).toThrow();
    expect(connectDevice.execute).not.toHaveBeenCalled();
  });

  it('lets a DomainError from device_connect propagate unchanged', async () => {
    const unreachable = new DomainError('DEVICE_UNREACHABLE', 'cannot reach emu:5555', 'Check the container is running');
    const connectDevice = { execute: vi.fn(() => Promise.reject(unreachable)) };
    const [definition] = connectTools({ connectDevice });
    await expect(definition!.run({ host: 'emu', port: 5555 }, { signal: undefined })).rejects.toBe(unreachable);
  });

  it('refuses an invalid device_connect host with INVALID_ARGUMENT and a hint', async () => {
    const connect = vi.fn();
    const [definition] = connectTools({ connectDevice: new ConnectDevice({ connect }) });
    const refusal = await definition!.run({ host: 'bad host;', port: 5555 }, { signal: undefined }).catch((error: unknown) => error);
    expect(refusal).toBeInstanceOf(DomainError);
    expect(refusal).toMatchObject({ code: 'INVALID_ARGUMENT' });
    expect((refusal as DomainError).hint).toContain('hostname');
    expect(connect).not.toHaveBeenCalled();
  });

  it('lets a DomainError from ui_tap_element propagate unchanged', async () => {
    const refusal = new DomainError('ELEMENT_NOT_UNIQUE', '10 UI Elements match', 'Give both text and id');
    const tapElement = { execute: vi.fn(() => Promise.reject(refusal)) };
    await expect(byName(elementTools({ tapElement }), 'ui_tap_element').run({ device: 'Pixel_9', id: 'android:id/title' }, { signal: undefined })).rejects.toBe(refusal);
  });

  it('hands ui_swipe each argument under its own field, with and without duration_ms', async () => {
    const tap = { execute: vi.fn() };
    const swipe = { execute: vi.fn(() => Promise.resolve({ from: { x: 1, y: 2 }, to: { x: 3, y: 4 }, durationMs: 300 })) };
    const input = { device: 'Pixel_9', start_x: 21, start_y: 22, end_x: 23, end_y: 24, image_width: 25, image_height: 26, screen_width: 27, screen_height: 28 };
    const definition = byName(gestureTools({ tap, swipe }), 'ui_swipe');
    const result = await definition.run({ ...input, duration_ms: 29 }, { signal: undefined });
    expect(swipe.execute).toHaveBeenLastCalledWith({
      device: 'Pixel_9', startX: 21, startY: 22, endX: 23, endY: 24, imageWidth: 25, imageHeight: 26, screenWidth: 27, screenHeight: 28, durationMs: 29,
    });
    expect(result).toEqual({ from: { x: 1, y: 2 }, to: { x: 3, y: 4 }, durationMs: 300 });

    await definition.run(input, { signal: undefined });
    expect(swipe.execute).toHaveBeenLastCalledWith({
      device: 'Pixel_9', startX: 21, startY: 22, endX: 23, endY: 24, imageWidth: 25, imageHeight: 26, screenWidth: 27, screenHeight: 28, durationMs: undefined,
    });
  });

  it('hands screen_info its device and returns the use case result, null app included', async () => {
    const nothingFocused = { execute: vi.fn(() => Promise.resolve({ package: null, activity: null, screen_signal: 'cd34' })) };
    const result = await byName(screenInfoTools({ getScreenInfo: nothingFocused }), 'screen_info').run({ device: 'Pixel_9' }, { signal: undefined });
    expect(nothingFocused.execute).toHaveBeenCalledWith({ device: 'Pixel_9' });
    expect(result).toEqual({ package: null, activity: null, screen_signal: 'cd34' });
  });
});
