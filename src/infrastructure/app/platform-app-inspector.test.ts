import { describe, expect, it } from "vitest";
import type { AppDetails } from "../../domain/app/app-details.js";
import { AppId } from "../../domain/app/app-id.js";
import type { AppInspector } from "../../domain/app/app-inspector.js";
import { DeviceId } from "../../domain/device/device-id.js";
import type { BootedDevice } from "../../domain/device/device.js";
import { PlatformAppInspector } from "./platform-app-inspector.js";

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

const ANDROID_ANSWER: AppDetails = { versionCode: 36, versionName: "16" };
const IOS_ANSWER: AppDetails = { versionName: "26.6.2" };

const route = async (device: BootedDevice, iosAnswer: AppDetails | undefined) => {
  const calls: string[] = [];
  const fake = (name: string, answer: AppDetails | undefined): AppInspector => ({
    inspect: (_device, app) => {
      calls.push(`${name}:${app}`);
      return Promise.resolve(answer);
    },
  });
  const result = await new PlatformAppInspector(fake("appium", iosAnswer), fake("adb", ANDROID_ANSWER)).inspect(
    device,
    AppId.parse("com.example.app"),
  );
  return { calls, result };
};

describe("PlatformAppInspector", () => {
  it("sends an emulator to adb only and returns its answer", async () => {
    expect(await route(emulator, IOS_ANSWER)).toEqual({ calls: ["adb:com.example.app"], result: ANDROID_ANSWER });
  });
  it("sends a Remote Device to adb only", async () => {
    expect(await route(remote, IOS_ANSWER)).toEqual({ calls: ["adb:com.example.app"], result: ANDROID_ANSWER });
  });
  it("sends a Physical Device to Appium only and returns its answer", async () => {
    expect(await route(phone, IOS_ANSWER)).toEqual({ calls: ["appium:com.example.app"], result: IOS_ANSWER });
  });
  it("returns undefined from the Appium side for an app that is not installed", async () => {
    expect(await route(phone, undefined)).toEqual({ calls: ["appium:com.example.app"], result: undefined });
  });
});
