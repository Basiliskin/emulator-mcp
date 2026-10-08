import { describe, expect, it } from "vitest";
import { DeviceId } from "../../domain/device/device-id.js";
import type { BootedDevice } from "../../domain/device/device.js";
import { DomainError } from "../../domain/shared/errors.js";
import { IosScreenCapturer, type PhoneScreen } from "./ios-screen-capturer.js";

const UDID = "00008110-000C65C82132801E";
const phone: BootedDevice = {
  platform: "ios",
  type: "physical",
  name: undefined,
  displayName: "Sergey Phone",
  address: DeviceId.parse(UDID),
  state: "booted",
};
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]);

const fakePhone = (locked: boolean, bytes: Uint8Array) => {
  const calls: string[] = [];
  const screen: PhoneScreen = {
    isLocked: (udid) => {
      calls.push(`isLocked ${udid}`);
      return Promise.resolve(locked);
    },
    screenshot: (udid) => {
      calls.push(`screenshot ${udid}`);
      return Promise.resolve(bytes);
    },
  };
  return { calls, capturer: new IosScreenCapturer(screen) };
};

describe("IosScreenCapturer", () => {
  it("checks the lock, then returns the PNG bytes from Appium", async () => {
    const { calls, capturer } = fakePhone(false, PNG);
    expect(await capturer.capture(phone)).toEqual(PNG);
    expect(calls).toEqual([`isLocked ${UDID}`, `screenshot ${UDID}`]);
  });

  it("refuses a locked phone with the unlock-by-hand hint and takes no screenshot", async () => {
    const { calls, capturer } = fakePhone(true, PNG);
    const error = (await capturer.capture(phone).catch((e: unknown) => e)) as DomainError;
    expect(error.code).toBe("SCREENSHOT_FAILED");
    expect(error.hint).toBe("The iPhone is locked; unlock it by hand. This server never types a passcode.");
    expect(calls).toEqual([`isLocked ${UDID}`]);
  });

  it("rejects bytes that are not a PNG as SCREENSHOT_FAILED", async () => {
    const { capturer } = fakePhone(false, new TextEncoder().encode("not an image"));
    await expect(capturer.capture(phone)).rejects.toMatchObject({ code: "SCREENSHOT_FAILED" });
  });
});
