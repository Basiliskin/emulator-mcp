import { describe, expect, it } from "vitest";
import { DeviceId } from "../../domain/device/device-id.js";
import type { BootedDevice } from "../../domain/device/device.js";
import { IosScreenTapper } from "./ios-screen-tapper.js";

const UDID = "00008110-000C65C82132801E";
const phone: BootedDevice = {
  platform: "ios",
  type: "physical",
  name: undefined,
  displayName: "Sergey Phone",
  address: DeviceId.parse(UDID),
  state: "booted",
};

describe("IosScreenTapper", () => {
  it("passes the udid and the point to Appium unchanged", async () => {
    const calls: unknown[][] = [];
    const tapper = new IosScreenTapper({
      tap: (...args) => {
        calls.push(args);
        return Promise.resolve();
      },
    });
    await tapper.tap(phone, { x: 195, y: 422 });
    expect(calls).toEqual([[UDID, 195, 422]]);
  });
});
