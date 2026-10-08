import { describe, expect, it } from "vitest";
import { DeviceId } from "../../domain/device/device-id.js";
import type { BootedDevice } from "../../domain/device/device.js";
import { Url } from "../../domain/url/url.js";
import type { UrlOpener } from "../../domain/url/url-opener.js";
import { PlatformUrlOpener } from "./platform-url-opener.js";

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
  const fake = (name: string): UrlOpener => ({
    open: (_device, url) => {
      calls.push(`${name}:${url}`);
      return Promise.resolve();
    },
  });
  await new PlatformUrlOpener(fake("appium"), fake("adb")).open(device, Url.parse("https://example.com/"));
  return calls;
};

describe("PlatformUrlOpener", () => {
  it("sends an emulator to adb only", async () => {
    expect(await route(emulator)).toEqual(["adb:https://example.com/"]);
  });
  it("sends a Remote Device to adb only", async () => {
    expect(await route(remote)).toEqual(["adb:https://example.com/"]);
  });
  it("sends a Physical Device to Appium only", async () => {
    expect(await route(phone)).toEqual(["appium:https://example.com/"]);
  });
  it("returns nothing from the chosen side and propagates its error", async () => {
    const failing: UrlOpener = { open: () => Promise.reject(new Error("phone side")) };
    const never: UrlOpener = { open: () => Promise.reject(new Error("wrong side")) };
    await expect(new PlatformUrlOpener(failing, never).open(phone, Url.parse("https://example.com/"))).rejects.toThrow("phone side");
    await expect(new PlatformUrlOpener(never, failing).open(emulator, Url.parse("https://example.com/"))).rejects.toThrow("phone side");
  });
});
