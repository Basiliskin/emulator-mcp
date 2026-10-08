import { z } from 'zod';
import type { ClearAppData } from '../../application/clear-app-data.js';
import type { GetAppInfo } from '../../application/get-app-info.js';
import type { InstallApp } from '../../application/install-app.js';
import type { InstallAppFromStore } from '../../application/install-app-from-store.js';
import type { LaunchApp } from '../../application/launch-app.js';
import type { TerminateApp } from '../../application/terminate-app.js';
import type { UninstallApp } from '../../application/uninstall-app.js';
import { defineTool, type ToolDefinition } from './tool-definition.js';

const APP_INFO_DESCRIPTION =
  "Reports whether an app is installed on a running Android device or on an iPhone, and which version. `device` is " +
  "the AVD name or adb serial, or the iPhone's UDID from device_list; `appId` is the Android package name or the " +
  'iPhone bundle id (e.g. com.example.app). Returns `{ app: { id, installed } }` and, for an installed Android app, ' +
  'also `versionCode` (a number) and `versionName` (a string, left out when the app declares none). On an iPhone ' +
  'only `versionName` can come back (the app version, left out when the phone gives none): `versionCode`, the ' +
  'display name, the icon, the size, the install date and the granted permissions are not returned. On Android the ' +
  'display name and the icon are not returned either: adb alone cannot read them. An app that is not installed is ' +
  'a normal answer with `installed: false`, not an error. An iPhone call takes under a second or two; ' +
  'APPIUM_UNAVAILABLE — Appium is not reachable; APP_CONTROL_FAILED — the phone refused, unlock it and try again. ' +
  'The device must be booted first: on a shut-down or still-booting device the error is DEVICE_NOT_BOOTED — call ' +
  'device_boot, then retry.';

const APP_LAUNCH_DESCRIPTION =
  "Opens an app on a running Android device or on an iPhone. `device` is the AVD name or adb serial, or the iPhone's " +
  'UDID from device_list; `appId` is the Android package name or the iPhone bundle id (e.g. com.example.app; an id ' +
  'with a hyphen is not accepted yet). Android opens the launcher activity. Returns `{ app: { id } }`. An app that is ' +
  'not installed (on Android, or with no launcher activity) is the error APP_NOT_INSTALLED — check with app_info. ' +
  'On an iPhone an app already running is brought forward, not restarted, and a call takes up to a few seconds; ' +
  'APPIUM_UNAVAILABLE — Appium is not reachable; APP_CONTROL_FAILED — the phone refused, unlock it and try again. ' +
  'The device must be booted first: on a shut-down or still-booting device the error is DEVICE_NOT_BOOTED — call ' +
  'device_boot, then retry.';

const APP_TERMINATE_DESCRIPTION =
  "Force-stops an app on a booted Android device or on an iPhone. `device` is the AVD name or adb serial, or the " +
  "iPhone's UDID from device_list; `appId` is the Android package name or the iPhone bundle id (e.g. " +
  'com.example.app; an id with a hyphen is not accepted yet). Returns `{ app: { id } }`. Succeeds without doing ' +
  'anything if the app is not running or not installed. On an iPhone a call takes up to a few seconds and the ' +
  'home screen follows; APPIUM_UNAVAILABLE — Appium is not reachable; APP_CONTROL_FAILED — the phone refused, ' +
  'unlock it and try again. The device must be booted first: on a shut-down or still-booting device the error is ' +
  'DEVICE_NOT_BOOTED — call device_boot, then retry.';

const APP_INSTALL_DESCRIPTION =
  'Installs an Android .apk onto a booted device, replacing an existing install of the same app. On a Physical Device (an iPhone) it is refused with UNSUPPORTED_ON_PHYSICAL_DEVICE: app_install_from_store is the iPhone way. `device` is ' +
  'the AVD name or adb serial from device_list; `path` is the absolute path of an .apk on the machine running ' +
  'this server (not on the device). Returns `{ app: { file } }`. Errors: INVALID_ARGUMENT — the path is not ' +
  'absolute, does not end in .apk, or the file does not exist; APP_INSTALL_FAILED — the device rejected the ' +
  "package, and the message carries Android's reason; DEVICE_NOT_BOOTED — call device_boot, then retry; " +
  'DEVICE_NOT_FOUND — check device_list; COMMAND_TIMEOUT — the install did not finish in 35 s.';

const APP_INSTALL_FROM_STORE_DESCRIPTION =
  "Installs a free app from the App Store onto an iPhone. `device` is the iPhone's UDID from device_list; `app` is " +
  'the numeric App Store id (e.g. 6753717048) or an apps.apple.com link that contains id<digits>. Android uses ' +
  'app_install with an .apk instead. Free apps only: a priced or otherwise unrecognised offer is refused with ' +
  'APP_INSTALL_FAILED and nothing is tapped. Tell the person BEFORE calling that they must confirm the install on ' +
  'the phone (it asks for the Apple ID password in a sheet); the call waits up to 50 s for that and the app to ' +
  'appear. This tool never types a password and never taps a price or Buy. Returns `{ app: { id } }` with the ' +
  'bundle id of the new app. An app that already shows Open is refused with APP_INSTALL_FAILED: use app_info or ' +
  'app_launch. Errors: INVALID_ARGUMENT — not a numeric id or an apps.apple.com link, or the device is not an ' +
  'iPhone; APP_INSTALL_FAILED — the store page is unavailable, shows no Get button, or is not a free offer; ' +
  'COMMAND_TIMEOUT — the app did not appear in time, so confirm on the phone, then check with app_info or call ' +
  'again; APPIUM_UNAVAILABLE — Appium is not reachable; APP_CONTROL_FAILED — the phone refused, unlock it and try ' +
  'again; DEVICE_NOT_BOOTED — call device_boot, then retry.';

const APP_CLEAR_DATA_DESCRIPTION =
  'Clears all stored data of an installed app on a booted Android device and leaves the app installed. On a Physical Device (an iPhone) it is refused with UNSUPPORTED_ON_PHYSICAL_DEVICE. ' +
  '`device` is the AVD name or adb serial; `appId` is the Android package name (e.g. com.example.app). ' +
  'Returns `{ app: { id } }`. An app that is not installed is the error APP_NOT_INSTALLED — check with ' +
  'app_info. The device must be booted first: on a shut-down or still-booting device the error is ' +
  'DEVICE_NOT_BOOTED — call device_boot, then retry.';

const APP_UNINSTALL_DESCRIPTION =
  "Uninstalls an installed app from a booted Android device or from an iPhone. `device` is the AVD name or adb " +
  "serial, or the iPhone's UDID from device_list; `appId` is the Android package name or the iPhone bundle id " +
  '(e.g. com.example.app; an id with a hyphen is not accepted yet). Returns `{ app: { id } }`. On an iPhone it ' +
  'permanently deletes the app and its data: pass only a bundle id the user named in this conversation, and ask ' +
  'first if unsure. The phone replies the same way for an app that is not installed, so a success does not prove ' +
  'the app was there or is gone: check with app_info. No dialog appears; a call takes up to a few seconds. Removing ' +
  'a protected iPhone app was not tried. On Android an app that is not installed is the error APP_NOT_INSTALLED — ' +
  'check with app_info; a protected app the device refuses to remove may be reported the same way. iPhone errors: ' +
  'APPIUM_UNAVAILABLE — Appium is not reachable; APP_CONTROL_FAILED — the phone refused, unlock it and try again. ' +
  'The device must be booted first: on a shut-down or still-booting device the error is DEVICE_NOT_BOOTED — call ' +
  'device_boot, then retry.';

export interface AppToolUseCases {
  readonly getAppInfo: Pick<GetAppInfo, 'execute'>;
  readonly launchApp: Pick<LaunchApp, 'execute'>;
  readonly terminateApp: Pick<TerminateApp, 'execute'>;
  readonly installApp: Pick<InstallApp, 'execute'>;
  readonly installAppFromStore: Pick<InstallAppFromStore, 'execute'>;
  readonly clearAppData: Pick<ClearAppData, 'execute'>;
  readonly uninstallApp: Pick<UninstallApp, 'execute'>;
}

const appInputShape = { device: z.string(), appId: z.string() };

export function appTools(useCases: AppToolUseCases): ToolDefinition[] {
  return [
    defineTool({
      name: 'app_info',
      description: APP_INFO_DESCRIPTION,
      inputShape: appInputShape,
      run: (input) => useCases.getAppInfo.execute(input),
    }),
    defineTool({
      name: 'app_launch',
      description: APP_LAUNCH_DESCRIPTION,
      inputShape: appInputShape,
      run: (input) => useCases.launchApp.execute(input),
    }),
    defineTool({
      name: 'app_terminate',
      description: APP_TERMINATE_DESCRIPTION,
      inputShape: appInputShape,
      run: (input) => useCases.terminateApp.execute(input),
    }),
    defineTool({
      name: 'app_install',
      description: APP_INSTALL_DESCRIPTION,
      inputShape: { device: z.string(), path: z.string() },
      run: (input) => useCases.installApp.execute(input),
    }),
    defineTool({
      name: 'app_install_from_store',
      description: APP_INSTALL_FROM_STORE_DESCRIPTION,
      inputShape: { device: z.string(), app: z.string() },
      run: (input) => useCases.installAppFromStore.execute(input),
    }),
    defineTool({
      name: 'app_clear_data',
      description: APP_CLEAR_DATA_DESCRIPTION,
      inputShape: appInputShape,
      run: (input) => useCases.clearAppData.execute(input),
    }),
    defineTool({
      name: 'app_uninstall',
      description: APP_UNINSTALL_DESCRIPTION,
      inputShape: appInputShape,
      run: (input) => useCases.uninstallApp.execute(input),
    }),
  ];
}
