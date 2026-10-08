import { describe, expect, it } from "vitest";
import { AppId } from "../../domain/app/app-id.js";
import { DeviceId } from "../../domain/device/device-id.js";
import type { BootedDevice } from "../../domain/device/device.js";
import { IosAppTerminator } from "./ios-app-terminator.js";

const UDID = "00008110-000C65C82132801E";
const phone: BootedDevice = {
  platform: "ios",
  type: "physical",
  name: undefined,
  displayName: "Sergey Phone",
  address: DeviceId.parse(UDID),
  state: "booted",
};

describe("IosAppTerminator", () => {
  it("passes the UDID and the bundle id to the phone", async () => {
    const calls: unknown[][] = [];
    const terminator = new IosAppTerminator({
      terminateApp: (...args) => {
        calls.push(args);
        return Promise.resolve();
      },
    });
    await terminator.terminate(phone, AppId.parse("com.apple.Preferences"));
    expect(calls).toEqual([[UDID, "com.apple.Preferences"]]);
  });
});
