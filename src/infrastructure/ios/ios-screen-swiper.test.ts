import { describe, expect, it } from "vitest";
import { DeviceId } from "../../domain/device/device-id.js";
import type { BootedDevice } from "../../domain/device/device.js";
import { IosScreenSwiper } from "./ios-screen-swiper.js";

const UDID = "00008110-000C65C82132801E";
const phone: BootedDevice = {
  platform: "ios",
  type: "physical",
  name: undefined,
  displayName: "Sergey Phone",
  address: DeviceId.parse(UDID),
  state: "booted",
};

describe("IosScreenSwiper", () => {
  it("passes the udid, both points and the duration in milliseconds to Appium unchanged", async () => {
    const calls: unknown[][] = [];
    const swiper = new IosScreenSwiper({
      swipe: (...args) => {
        calls.push(args);
        return Promise.resolve();
      },
    });
    await swiper.swipe(phone, { x: 10, y: 600 }, { x: 10, y: 100 }, 300);
    expect(calls).toEqual([[UDID, 10, 600, 10, 100, 300]]);
  });
});
