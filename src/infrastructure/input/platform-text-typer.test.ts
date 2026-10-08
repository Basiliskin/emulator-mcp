import { describe, expect, it } from "vitest";
import { DeviceId } from "../../domain/device/device-id.js";
import type { BootedDevice } from "../../domain/device/device.js";
import type { PhoneTextTyper } from "../../domain/input/phone-text-typer.js";
import type { TextTyper } from "../../domain/input/text-typer.js";
import { TypedText } from "../../domain/input/typed-text.js";
import { PlatformTextTyper } from "./platform-text-typer.js";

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

const route = async (device: BootedDevice) => {
  const calls: string[] = [];
  const fake = (name: string): TextTyper & PhoneTextTyper => ({
    type: (_device, text) => {
      calls.push(`${name}:${text}`);
      return Promise.resolve();
    },
  });
  await new PlatformTextTyper(fake("appium"), fake("adb")).type(device, TypedText.parse("dummy-value"));
  return calls;
};

describe("PlatformTextTyper", () => {
  it("sends an emulator to adb", async () => {
    expect(await route(emulator)).toEqual(["adb:dummy-value"]);
  });
  it("sends a Physical Device to Appium", async () => {
    expect(await route(phone)).toEqual(["appium:dummy-value"]);
  });
});
