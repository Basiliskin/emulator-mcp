import { describe, expect, it } from "vitest";
import { DeviceId } from "../../domain/device/device-id.js";
import type { BootedDevice } from "../../domain/device/device.js";
import type { ForegroundAppReader } from "../../domain/screen/foreground-app-reader.js";
import { PlatformForegroundAppReader } from "./platform-foreground-app-reader.js";

const recording = (name: string, calls: string[]): ForegroundAppReader => ({
  read: () => {
    calls.push(name);
    return Promise.resolve({ package: name, activity: null });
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

describe("PlatformForegroundAppReader", () => {
  const setup = () => {
    const iphoneCalls: string[] = [];
    const androidCalls: string[] = [];
    return {
      iphoneCalls,
      androidCalls,
      reader: new PlatformForegroundAppReader(
        recording("iphone", iphoneCalls),
        recording("android", androidCalls),
      ),
    };
  };

  it("sends an emulator to the Android reader and never to the iPhone reader", async () => {
    const { iphoneCalls, androidCalls, reader } = setup();
    await reader.read(emulator);
    expect(androidCalls).toEqual(["android"]);
    expect(iphoneCalls).toEqual([]);
  });

  it("sends a Remote Device to the Android reader", async () => {
    const { iphoneCalls, androidCalls, reader } = setup();
    await reader.read({ ...emulator, remote: true });
    expect(androidCalls).toEqual(["android"]);
    expect(iphoneCalls).toEqual([]);
  });

  it("sends a Physical Device to the iPhone reader and never to the Android reader", async () => {
    const { iphoneCalls, androidCalls, reader } = setup();
    await reader.read(phone);
    expect(iphoneCalls).toEqual(["iphone"]);
    expect(androidCalls).toEqual([]);
  });
});
