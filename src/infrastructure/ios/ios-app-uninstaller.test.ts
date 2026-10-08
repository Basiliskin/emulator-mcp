import { describe, expect, it } from "vitest";
import { AppId } from "../../domain/app/app-id.js";
import { DeviceId } from "../../domain/device/device-id.js";
import type { BootedDevice } from "../../domain/device/device.js";
import { IosAppUninstaller } from "./ios-app-uninstaller.js";

const UDID = "00008110-000C65C82132801E";
const phone: BootedDevice = {
  platform: "ios",
  type: "physical",
  name: undefined,
  displayName: "Sergey Phone",
  address: DeviceId.parse(UDID),
  state: "booted",
};

describe("IosAppUninstaller", () => {
  it("passes the UDID and the bundle id to the phone", async () => {
    const calls: unknown[][] = [];
    const uninstaller = new IosAppUninstaller({
      removeApp: (...args) => {
        calls.push(args);
        return Promise.resolve();
      },
    });
    await uninstaller.uninstall(phone, AppId.parse("dk.bodot.plankfree"));
    expect(calls).toEqual([[UDID, "dk.bodot.plankfree"]]);
  });
});
