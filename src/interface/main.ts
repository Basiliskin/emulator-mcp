#!/usr/bin/env node
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { BootDevice } from '../application/boot-device.js';
import { ConnectDevice } from '../application/connect-device.js';
import { ClearAppData } from '../application/clear-app-data.js';
import { DumpUi } from '../application/dump-ui.js';
import { GetAppInfo } from '../application/get-app-info.js';
import { GetScreenInfo } from '../application/get-screen-info.js';
import { GetDeviceStatus } from '../application/get-device-status.js';
import { InstallApp } from '../application/install-app.js';
import { InstallAppFromStore } from '../application/install-app-from-store.js';
import { LaunchApp } from '../application/launch-app.js';
import { ListDevices } from '../application/list-devices.js';
import { OpenUrl } from '../application/open-url.js';
import { PressKey } from '../application/press-key.js';
import { SetPermission } from '../application/set-permission.js';
import { ShutdownDevice } from '../application/shutdown-device.js';
import { SwipeScreen } from '../application/swipe-screen.js';
import { TapElement } from '../application/tap-element.js';
import { TapScreen } from '../application/tap-screen.js';
import { TakeScreenshot } from '../application/take-screenshot.js';
import { TerminateApp } from '../application/terminate-app.js';
import { TypeSecret } from '../application/type-secret.js';
import { TypeText } from '../application/type-text.js';
import { UninstallApp } from '../application/uninstall-app.js';
import { WaitForScreenChange } from '../application/wait-for-screen-change.js';
import { IosStoreAppInstaller } from '../infrastructure/ios/ios-store-app-installer.js';
import { IosAppUninstaller } from '../infrastructure/ios/ios-app-uninstaller.js';
import { AppiumSession } from '../infrastructure/ios/appium-session.js';
import { readAppiumSettings } from '../infrastructure/ios/appium-settings.js';
import { IosPhysicalDeviceCatalog } from '../infrastructure/ios/ios-physical-device-catalog.js';
import { IosAppLauncher } from '../infrastructure/ios/ios-app-launcher.js';
import { IosUrlOpener } from '../infrastructure/ios/ios-url-opener.js';
import { IosAppTerminator } from '../infrastructure/ios/ios-app-terminator.js';
import { IosKeyPresser } from '../infrastructure/ios/ios-key-presser.js';
import { IosScreenCapturer } from '../infrastructure/ios/ios-screen-capturer.js';
import { IosScreenSwiper } from '../infrastructure/ios/ios-screen-swiper.js';
import { IosScreenTapper } from '../infrastructure/ios/ios-screen-tapper.js';
import { IosTextTyper } from '../infrastructure/ios/ios-text-typer.js';
import { IosForegroundAppReader } from '../infrastructure/ios/ios-foreground-app-reader.js';
import { IosUiTreeReader } from '../infrastructure/ios/ios-ui-tree-reader.js';
import { Adb } from '../infrastructure/android/adb.js';
import { AndroidAppDataClearer } from '../infrastructure/android/android-app-data-clearer.js';
import { AndroidAppInspector } from '../infrastructure/android/android-app-inspector.js';
import { AndroidAppInstaller } from '../infrastructure/android/android-app-installer.js';
import { AndroidAppLauncher } from '../infrastructure/android/android-app-launcher.js';
import { AndroidAppTerminator } from '../infrastructure/android/android-app-terminator.js';
import { AndroidAppUninstaller } from '../infrastructure/android/android-app-uninstaller.js';
import { AndroidDeviceConnector } from '../infrastructure/android/android-device-connector.js';
import { AndroidDeviceCatalog } from '../infrastructure/android/android-device-catalog.js';
import { ConnectedNetworkDevices } from '../infrastructure/android/connected-network-devices.js';
import { AndroidEmulatorBooter } from '../infrastructure/android/android-emulator-booter.js';
import { AndroidEmulatorStopper } from '../infrastructure/android/android-emulator-stopper.js';
import { AndroidForegroundAppReader } from '../infrastructure/android/android-foreground-app-reader.js';
import { AndroidKeyPresser } from '../infrastructure/android/android-key-presser.js';
import { AndroidPermissionSetter } from '../infrastructure/android/android-permission-setter.js';
import { AndroidUiTreeReader } from '../infrastructure/android/android-ui-tree-reader.js';
import { AndroidScreenCapturer } from '../infrastructure/android/android-screen-capturer.js';
import { AndroidScreenSwiper } from '../infrastructure/android/android-screen-swiper.js';
import { AndroidScreenTapper } from '../infrastructure/android/android-screen-tapper.js';
import { AndroidTextTyper } from '../infrastructure/android/android-text-typer.js';
import { AndroidUrlOpener } from '../infrastructure/android/android-url-opener.js';
import { FileScreenshotStore } from '../infrastructure/artifact/file-screenshot-store.js';
import { PngScreenshotShrinker } from '../infrastructure/image/png-screenshot-shrinker.js';
import { PlatformAppLauncher } from '../infrastructure/app/platform-app-launcher.js';
import { PlatformAppUninstaller } from '../infrastructure/app/platform-app-uninstaller.js';
import { PlatformUrlOpener } from '../infrastructure/url/platform-url-opener.js';
import { PlatformAppInspector } from '../infrastructure/app/platform-app-inspector.js';
import { IosAppInspector } from '../infrastructure/ios/ios-app-inspector.js';
import { PlatformAppTerminator } from '../infrastructure/app/platform-app-terminator.js';
import { PlatformTextTyper } from '../infrastructure/input/platform-text-typer.js';
import { PlatformKeyPresser } from '../infrastructure/input/platform-key-presser.js';
import { PlatformScreenSwiper } from '../infrastructure/input/platform-screen-swiper.js';
import { PlatformScreenTapper } from '../infrastructure/input/platform-screen-tapper.js';
import { PlatformForegroundAppReader } from '../infrastructure/screen/platform-foreground-app-reader.js';
import { PlatformScreenCapturer } from '../infrastructure/screen/platform-screen-capturer.js';
import { PlatformUiTreeReader } from '../infrastructure/ui/platform-ui-tree-reader.js';
import { NodeCommandRunner } from '../infrastructure/command/node-command-runner.js';
import { EmulatorProcessRegistry } from '../infrastructure/process/emulator-process-registry.js';
import { installExitCleanup } from './exit-cleanup.js';
import { EnvironmentSecretStore } from '../infrastructure/environment/environment-secret-store.js';
import { appTools } from './mcp/app-tools.js';
import { connectTools } from './mcp/connect-tools.js';
import { deviceTools } from './mcp/device-tools.js';
import { dumpTools } from './mcp/dump-tools.js';
import { elementTools } from './mcp/element-tools.js';
import { gestureTools } from './mcp/gesture-tools.js';
import { permissionTools } from './mcp/permission-tools.js';
import { secretTools } from './mcp/secret-tools.js';
import { screenInfoTools } from './mcp/screen-info-tools.js';
import { screenTools } from './mcp/screen-tools.js';
import { createServer } from './mcp/server.js';
import { textTools } from './mcp/text-tools.js';
import { uiTools } from './mcp/ui-tools.js';
import { urlTools } from './mcp/url-tools.js';
import { waitTools } from './mcp/wait-tools.js';

async function main(): Promise<void> {
  const registry = new EmulatorProcessRegistry();
  installExitCleanup({ registry, signals: process, stdin: process.stdin, exit: (code) => process.exit(code) });
  const runner = new NodeCommandRunner();
  const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));
  const now = (): number => Date.now();
  const connectedNetworkDevices = new ConnectedNetworkDevices();
  const adb = new Adb(runner, { adbPath: 'adb', commandTimeoutMs: 30_000 }, connectedNetworkDevices);
  const catalog = new AndroidDeviceCatalog(runner, adb, {
    emulatorPath: 'emulator',
    commandTimeoutMs: 30_000,
  }, connectedNetworkDevices);
  const iosCatalog = new IosPhysicalDeviceCatalog(runner);
  const booter = new AndroidEmulatorBooter({
    adb,
    registry,
    emulatorPath: 'emulator',
    bootTimeoutMs: 120_000,
    pollIntervalMs: 1_000,
    sleep,
    now,
  });
  const stopper = new AndroidEmulatorStopper({
    adb,
    registry,
    shutdownTimeoutMs: 15_000,
    pollIntervalMs: 1_000,
    sleep,
    now,
  });
  const installer = new AndroidAppInstaller(adb, { installTimeoutMs: 35_000 });
  const clearer = new AndroidAppDataClearer(adb);
  const uninstaller = new AndroidAppUninstaller(adb);
  const permissionSetter = new AndroidPermissionSetter(adb);
  const textTyper = new AndroidTextTyper(adb);
  const appiumSession = new AppiumSession(fetch, () => readAppiumSettings(process.env));
  const storeInstaller = new IosStoreAppInstaller(appiumSession, { timeoutMs: 50_000, pollIntervalMs: 2_000, pageSettleMs: 4_000 });
  const platformUninstaller = new PlatformAppUninstaller(new IosAppUninstaller(appiumSession), uninstaller);
  const inspector = new PlatformAppInspector(new IosAppInspector(appiumSession), new AndroidAppInspector(adb));
  const terminator = new PlatformAppTerminator(new IosAppTerminator(appiumSession), new AndroidAppTerminator(adb));
  const launcher = new PlatformAppLauncher(new IosAppLauncher(appiumSession), new AndroidAppLauncher(adb));
  const keyPresser = new PlatformKeyPresser(new IosKeyPresser(appiumSession), new AndroidKeyPresser(adb));
  const screenCapturer = new PlatformScreenCapturer(
    new IosScreenCapturer(appiumSession),
    new AndroidScreenCapturer(adb),
  );
  const screenshotStore = new FileScreenshotStore({ artifactsDirectory: join(tmpdir(), 'emulator-mcp'), now });
  const screenshotShrinker = new PngScreenshotShrinker();
  const screenTapper = new PlatformScreenTapper(new IosScreenTapper(appiumSession), new AndroidScreenTapper(adb));
  const screenSwiper = new PlatformScreenSwiper(new IosScreenSwiper(appiumSession), new AndroidScreenSwiper(adb));
  const uiTreeReader = new AndroidUiTreeReader(adb);
  const dumpUiTreeReader = new PlatformUiTreeReader(new IosUiTreeReader(appiumSession), uiTreeReader);
  const urlOpener = new PlatformUrlOpener(new IosUrlOpener(appiumSession), new AndroidUrlOpener(adb));
  const foregroundAppReader = new AndroidForegroundAppReader(adb);
  const platformForegroundAppReader = new PlatformForegroundAppReader(new IosForegroundAppReader(appiumSession), foregroundAppReader);
  const server = createServer([
    ...deviceTools({
      listDevices: new ListDevices([catalog, iosCatalog]),
      bootDevice: new BootDevice([catalog, iosCatalog], booter),
      getDeviceStatus: new GetDeviceStatus([catalog, iosCatalog]),
      shutdownDevice: new ShutdownDevice([catalog, iosCatalog], stopper),
    }),
    ...appTools({
      getAppInfo: new GetAppInfo([catalog, iosCatalog], inspector),
      launchApp: new LaunchApp([catalog, iosCatalog], launcher),
      terminateApp: new TerminateApp([catalog, iosCatalog], terminator),
      installApp: new InstallApp([catalog, iosCatalog], installer),
      installAppFromStore: new InstallAppFromStore([catalog, iosCatalog], storeInstaller),
      clearAppData: new ClearAppData([catalog, iosCatalog], clearer),
      uninstallApp: new UninstallApp([catalog, iosCatalog], platformUninstaller),
    }),
    ...uiTools({ pressKey: new PressKey([catalog, iosCatalog], keyPresser) }),
    ...permissionTools({ setPermission: new SetPermission([catalog, iosCatalog], permissionSetter) }),
    ...textTools({ typeText: new TypeText([catalog, iosCatalog], textTyper, new IosTextTyper(appiumSession)) }),
    ...screenTools({ takeScreenshot: new TakeScreenshot([catalog, iosCatalog], screenCapturer, screenshotStore, screenshotShrinker) }),
    ...gestureTools({ tap: new TapScreen([catalog, iosCatalog], screenTapper), swipe: new SwipeScreen([catalog, iosCatalog], screenSwiper) }),
    ...dumpTools({ dumpUi: new DumpUi([catalog, iosCatalog], dumpUiTreeReader) }),
    ...elementTools({ tapElement: new TapElement([catalog, iosCatalog], dumpUiTreeReader, screenTapper) }),
    ...urlTools({ openUrl: new OpenUrl([catalog, iosCatalog], urlOpener) }),
    ...waitTools({ waitForScreenChange: new WaitForScreenChange([catalog, iosCatalog], dumpUiTreeReader, platformForegroundAppReader, sleep, now) }),
    ...screenInfoTools({ getScreenInfo: new GetScreenInfo([catalog, iosCatalog], dumpUiTreeReader, platformForegroundAppReader) }),
    ...secretTools({ typeSecret: new TypeSecret([catalog, iosCatalog], dumpUiTreeReader, platformForegroundAppReader, new EnvironmentSecretStore(process.env), new PlatformTextTyper(new IosTextTyper(appiumSession), textTyper), sleep, now) }),
    ...connectTools({ connectDevice: new ConnectDevice(new AndroidDeviceConnector(adb, connectedNetworkDevices)) }),
  ]);
  await server.connect(new StdioServerTransport());
  console.error('emulator-mcp: listening on stdio');
}

main().catch((error: unknown) => {
  console.error('emulator-mcp: fatal error', error);
  process.exit(1);
});
