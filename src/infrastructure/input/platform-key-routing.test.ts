import { describe, expect, it } from "vitest";
import { DeviceId } from "../../domain/device/device-id.js";
import type { BootedDevice } from "../../domain/device/device.js";
import type { KeyPresser } from "../../domain/input/key-presser.js";
import { PlatformKeyPresser } from "./platform-key-presser.js";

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
  const fake = (name: string): KeyPresser => ({
    press: (_device, key) => {
      calls.push(`${name}:${key}`);
      return Promise.resolve();
    },
  });
  await new PlatformKeyPresser(fake("appium"), fake("adb")).press(device, "home");
  return calls;
};

describe("PlatformKeyPresser", () => {
  it("sends an emulator to adb", async () => {
    expect(await route(emulator)).toEqual(["adb:home"]);
  });
  it("sends a Remote Device to adb", async () => {
    expect(await route(remote)).toEqual(["adb:home"]);
  });
  it("sends a Physical Device to Appium", async () => {
    expect(await route(phone)).toEqual(["appium:home"]);
  });
});
