import { describe, expect, it } from "vitest";
import { DeviceId } from "../../domain/device/device-id.js";
import type { BootedDevice } from "../../domain/device/device.js";
import type { UiTree } from "../../domain/ui/ui-tree.js";
import type { UiTreeReader } from "../../domain/ui/ui-tree-reader.js";
import { PlatformUiTreeReader } from "./platform-ui-tree-reader.js";

const treeOf = (width: number): UiTree => ({ screenSize: { width, height: 100 }, elements: [] });

const recording = (name: string, width: number, calls: string[]): UiTreeReader => ({
  read: () => {
    calls.push(name);
    return Promise.resolve(treeOf(width));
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

describe("PlatformUiTreeReader", () => {
  const setup = () => {
    const calls: string[] = [];
    return { calls, reader: new PlatformUiTreeReader(recording("appium", 1, calls), recording("adb", 2, calls)) };
  };

  it("sends an emulator to adb", async () => {
    const { calls, reader } = setup();
    expect((await reader.read(emulator)).screenSize.width).toBe(2);
    expect(calls).toEqual(["adb"]);
  });

  it("sends a Remote Device to adb", async () => {
    const { calls, reader } = setup();
    await reader.read({ ...emulator, remote: true });
    expect(calls).toEqual(["adb"]);
  });

  it("sends a Physical Device to Appium", async () => {
    const { calls, reader } = setup();
    expect((await reader.read(phone)).screenSize.width).toBe(1);
    expect(calls).toEqual(["appium"]);
  });
});
