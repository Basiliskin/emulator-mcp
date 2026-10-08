import { z } from 'zod';
import type { ClearAppData } from '../../application/clear-app-data.js';
import type { GetAppInfo } from '../../application/get-app-info.js';
import type { InstallApp } from '../../application/install-app.js';
import type { LaunchApp } from '../../application/launch-app.js';
import type { TerminateApp } from '../../application/terminate-app.js';
import type { UninstallApp } from '../../application/uninstall-app.js';
import { defineTool, type ToolDefinition } from './tool-definition.js';

const APP_INFO_DESCRIPTION =
  'Reports whether an app is installed on a running Android device, and which version. `device` is the AVD name or ' +
  'adb serial; `appId` is the Android package name (e.g. com.example.app). Returns `{ app: { id, installed } }` ' +
  'and, for an installed app, also `versionCode` (a number) and `versionName` (a string, left out when the app ' +
  'declares none). The display name and the icon are not returned: adb alone cannot read them. An app that is ' +
  'not installed is a normal answer with `installed: false`, not an error. The device must be booted first: on a ' +
  'shut-down or still-booting device the error is DEVICE_NOT_BOOTED — call device_boot, then retry.';

const APP_LAUNCH_DESCRIPTION =
  "Opens an app's launcher activity on a running Android device. `device` is the AVD name or adb serial; " +
  '`appId` is the Android package name (e.g. com.example.app). Returns `{ app: { id } }`. An app that is not ' +
  'installed or has no launcher activity is the error APP_NOT_INSTALLED — check with app_info. The device must ' +
  'be booted first: on a shut-down or still-booting device the error is DEVICE_NOT_BOOTED — call device_boot, ' +
  'then retry.';

const APP_TERMINATE_DESCRIPTION =
  'Force-stops an app on a booted Android device. `device` is the AVD name or adb serial; `appId` is the ' +
  'Android package name (e.g. com.example.app). Returns `{ app: { id } }`. Succeeds without doing anything if ' +
  'the app is not running or not installed. The device must be booted first: on a shut-down or still-booting ' +
  'device the error is DEVICE_NOT_BOOTED — call device_boot, then retry.';

const APP_INSTALL_DESCRIPTION =
  'Installs an Android .apk onto a booted device, replacing an existing install of the same app. On a Physical Device (an iPhone) it is refused with UNSUPPORTED_ON_PHYSICAL_DEVICE. `device` is ' +
  'the AVD name or adb serial from device_list; `path` is the absolute path of an .apk on the machine running ' +
  'this server (not on the device). Returns `{ app: { file } }`. Errors: INVALID_ARGUMENT — the path is not ' +
  'absolute, does not end in .apk, or the file does not exist; APP_INSTALL_FAILED — the device rejected the ' +
  "package, and the message carries Android's reason; DEVICE_NOT_BOOTED — call device_boot, then retry; " +
  'DEVICE_NOT_FOUND — check device_list; COMMAND_TIMEOUT — the install did not finish in 35 s.';

const APP_CLEAR_DATA_DESCRIPTION =
  'Clears all stored data of an installed app on a booted Android device and leaves the app installed. On a Physical Device (an iPhone) it is refused with UNSUPPORTED_ON_PHYSICAL_DEVICE. ' +
  '`device` is the AVD name or adb serial; `appId` is the Android package name (e.g. com.example.app). ' +
  'Returns `{ app: { id } }`. An app that is not installed is the error APP_NOT_INSTALLED — check with ' +
  'app_info. The device must be booted first: on a shut-down or still-booting device the error is ' +
  'DEVICE_NOT_BOOTED — call device_boot, then retry.';

const APP_UNINSTALL_DESCRIPTION =
  'Uninstalls an installed app from a booted Android device. `device` is the AVD name or adb serial; `appId` ' +
  'is the Android package name (e.g. com.example.app). Returns `{ app: { id } }`. An app that is not installed ' +
  'is the error APP_NOT_INSTALLED — check with app_info; a protected app the device refuses to remove may be ' +
  'reported the same way. The device must be booted first: on a shut-down or still-booting device the error is ' +
  'DEVICE_NOT_BOOTED — call device_boot, then retry.';

export interface AppToolUseCases {
  readonly getAppInfo: Pick<GetAppInfo, 'execute'>;
  readonly launchApp: Pick<LaunchApp, 'execute'>;
  readonly terminateApp: Pick<TerminateApp, 'execute'>;
  readonly installApp: Pick<InstallApp, 'execute'>;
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
