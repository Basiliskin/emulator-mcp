import { describe, expect, it } from "vitest";
import { DeviceId } from "../../domain/device/device-id.js";
import type { BootedDevice } from "../../domain/device/device.js";
import { PhoneText } from "../../domain/input/phone-text.js";
import { IosTextTyper } from "./ios-text-typer.js";

const UDID = "00008110-000C65C82132801E";
const phone: BootedDevice = {
  platform: "ios",
  type: "physical",
  name: undefined,
  displayName: "Sergey Phone",
  address: DeviceId.parse(UDID),
  state: "booted",
};

describe("IosTextTyper", () => {
  it("passes the udid and the text to Appium unchanged", async () => {
    const calls: unknown[][] = [];
    const typer = new IosTextTyper({
      typeText: (...args) => {
        calls.push(args);
        return Promise.resolve();
      },
    });
    await typer.type(phone, PhoneText.parse('é日本 "✓"\n'));
    expect(calls).toEqual([[UDID, 'é日本 "✓"\n']]);
  });
});
