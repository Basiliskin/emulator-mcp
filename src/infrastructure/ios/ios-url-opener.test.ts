import { describe, expect, it } from "vitest";
import { DeviceId } from "../../domain/device/device-id.js";
import type { BootedDevice } from "../../domain/device/device.js";
import { Url } from "../../domain/url/url.js";
import { IosUrlOpener } from "./ios-url-opener.js";

const UDID = "00008110-000C65C82132801E";
const phone: BootedDevice = {
  platform: "ios",
  type: "physical",
  name: undefined,
  displayName: "Sergey Phone",
  address: DeviceId.parse(UDID),
  state: "booted",
};

describe("IosUrlOpener", () => {
  it("passes the UDID and the URL to the phone", async () => {
    const calls: unknown[][] = [];
    const opener = new IosUrlOpener({
      openUrl: (...args) => {
        calls.push(args);
        return Promise.resolve();
      },
    });
    await opener.open(phone, Url.parse("https://example.com/a?b=1#c"));
    expect(calls).toEqual([[UDID, "https://example.com/a?b=1#c"]]);
  });
});
