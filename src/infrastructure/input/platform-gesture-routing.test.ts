import { describe, expect, it } from "vitest";
import { DeviceId } from "../../domain/device/device-id.js";
import type { BootedDevice } from "../../domain/device/device.js";
import type { ScreenSwiper } from "../../domain/input/screen-swiper.js";
import type { ScreenTapper } from "../../domain/input/screen-tapper.js";
import { PlatformScreenSwiper } from "./platform-screen-swiper.js";
import { PlatformScreenTapper } from "./platform-screen-tapper.js";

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
const from = { x: 1, y: 2 };
const to = { x: 3, y: 4 };

const tapperRoute = async (device: BootedDevice) => {
  const calls: string[] = [];
  const fake = (name: string): ScreenTapper => ({
    tap: () => {
      calls.push(name);
      return Promise.resolve();
    },
  });
  await new PlatformScreenTapper(fake("appium"), fake("adb")).tap(device, from);
  return calls;
};

const swiperRoute = async (device: BootedDevice) => {
  const calls: string[] = [];
  const fake = (name: string): ScreenSwiper => ({
    swipe: () => {
      calls.push(name);
      return Promise.resolve();
    },
  });
  await new PlatformScreenSwiper(fake("appium"), fake("adb")).swipe(device, from, to, 300);
  return calls;
};

describe("PlatformScreenTapper", () => {
  it("sends an emulator to adb", async () => {
    expect(await tapperRoute(emulator)).toEqual(["adb"]);
  });
  it("sends a Remote Device to adb", async () => {
    expect(await tapperRoute(remote)).toEqual(["adb"]);
  });
  it("sends a Physical Device to Appium", async () => {
    expect(await tapperRoute(phone)).toEqual(["appium"]);
  });
});

describe("PlatformScreenSwiper", () => {
  it("sends an emulator to adb", async () => {
    expect(await swiperRoute(emulator)).toEqual(["adb"]);
  });
  it("sends a Remote Device to adb", async () => {
    expect(await swiperRoute(remote)).toEqual(["adb"]);
  });
  it("sends a Physical Device to Appium", async () => {
    expect(await swiperRoute(phone)).toEqual(["appium"]);
  });
});
