import { describe, expect, it } from "vitest";
import { DeviceId } from "../../domain/device/device-id.js";
import type { BootedDevice } from "../../domain/device/device.js";
import { KEY_NAMES, PHYSICAL_DEVICE_KEY_NAMES, type Key } from "../../domain/input/key.js";
import { IosKeyPresser } from "./ios-key-presser.js";

const UDID = "00008110-000C65C82132801E";
const phone: BootedDevice = {
  platform: "ios",
  type: "physical",
  name: undefined,
  displayName: "Sergey Phone",
  address: DeviceId.parse(UDID),
  state: "booted",
};

const pressed = async (key: Key) => {
  const calls: unknown[][] = [];
  const presser = new IosKeyPresser({
    pressButton: (...args) => {
      calls.push(args);
      return Promise.resolve();
    },
  });
  await presser.press(phone, key);
  return calls;
};

describe("IosKeyPresser", () => {
  it.each([
    ["home", "home"],
    ["volume_up", "volumeUp"],
    ["volume_down", "volumeDown"],
  ] as const)("maps %s to the Appium button %s", async (key, button) => {
    expect(await pressed(key)).toEqual([[UDID, button]]);
  });

  it("covers every Key the phone supports", () => {
    expect([...PHYSICAL_DEVICE_KEY_NAMES].sort()).toEqual(["home", "volume_down", "volume_up"]);
  });

  it.each(KEY_NAMES.filter((key) => !(PHYSICAL_DEVICE_KEY_NAMES as readonly string[]).includes(key)))(
    "never sends %s to the phone",
    async (key) => {
      const calls: unknown[][] = [];
      const presser = new IosKeyPresser({
        pressButton: (...args) => {
          calls.push(args);
          return Promise.resolve();
        },
      });
      await expect(presser.press(phone, key)).rejects.toThrow(key);
      expect(calls).toEqual([]);
    },
  );
});
