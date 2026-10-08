import { describe, expect, it } from "vitest";
import { DeviceId } from "../../domain/device/device-id.js";
import type { BootedDevice } from "../../domain/device/device.js";
import type { ScreenCapturer } from "../../domain/screen/screen-capturer.js";
import { PlatformScreenCapturer } from "./platform-screen-capturer.js";

const recording = (name: string, calls: string[]): ScreenCapturer => ({
  capture: () => {
    calls.push(name);
    return Promise.resolve(new Uint8Array());
  },
});

const emulator: BootedDevice = {
  platform: "android",
  type: "emulator",
  name: DeviceId.parse("Pixel_9"),
  address: DeviceId.parse("emulator-5554"),
  state: "booted",
};
const phone: BootedDevice = {
  platform: "ios",
  type: "physical",
  name: undefined,
  displayName: "Sergey Phone",
  address: DeviceId.parse("00008110-000C65C82132801E"),
  state: "booted",
};

describe("PlatformScreenCapturer", () => {
  const setup = () => {
    const calls: string[] = [];
    return { calls, capturer: new PlatformScreenCapturer(recording("appium", calls), recording("adb", calls)) };
  };

  it("sends an emulator to adb", async () => {
    const { calls, capturer } = setup();
    await capturer.capture(emulator);
    expect(calls).toEqual(["adb"]);
  });

  it("sends a Remote Device to adb", async () => {
    const { calls, capturer } = setup();
    await capturer.capture({ ...emulator, remote: true });
    expect(calls).toEqual(["adb"]);
  });

  it("sends a Physical Device to Appium", async () => {
    const { calls, capturer } = setup();
    await capturer.capture(phone);
    expect(calls).toEqual(["appium"]);
  });
});
