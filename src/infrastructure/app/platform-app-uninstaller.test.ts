import { describe, expect, it } from "vitest";
import { AppId } from "../../domain/app/app-id.js";
import type { AppUninstaller } from "../../domain/app/app-uninstaller.js";
import { DeviceId } from "../../domain/device/device-id.js";
import type { BootedDevice } from "../../domain/device/device.js";
import { PlatformAppUninstaller } from "./platform-app-uninstaller.js";

const emulator: BootedDevice = {
  platform: "android",
  type: "emulator",
  name: DeviceId.parse("Pixel_9"),
  address: DeviceId.parse("emulator-5554"),
  state: "booted",
};
const remote: BootedDevice = { ...emulator, remote: true };
const phone: BootedDevice = {
  platform: "ios",
  type: "physical",
  name: undefined,
  displayName: "Sergey Phone",
  address: DeviceId.parse("00008110-000C65C82132801E"),
  state: "booted",
};

const route = async (device: BootedDevice) => {
  const calls: string[] = [];
  const fake = (name: string): AppUninstaller => ({
    uninstall: (_device, app) => {
      calls.push(`${name}:${app}`);
      return Promise.resolve();
    },
  });
  await new PlatformAppUninstaller(fake("appium"), fake("adb")).uninstall(device, AppId.parse("com.example.app"));
  return calls;
};

describe("PlatformAppUninstaller", () => {
  it("sends an emulator to adb only", async () => {
    expect(await route(emulator)).toEqual(["adb:com.example.app"]);
  });
  it("sends a Remote Device to adb only", async () => {
    expect(await route(remote)).toEqual(["adb:com.example.app"]);
  });
  it("sends a Physical Device to Appium only", async () => {
    expect(await route(phone)).toEqual(["appium:com.example.app"]);
  });
});
