import { describe, expect, it } from "vitest";
import { DeviceId } from "../../domain/device/device-id.js";
import type { BootedDevice } from "../../domain/device/device.js";
import { DomainError } from "../../domain/shared/errors.js";
import { textFieldPageSource } from "./appium-page-source-fixture.js";
import { IosUiTreeReader, type PhonePageSource } from "./ios-ui-tree-reader.js";

const UDID = "00008110-000C65C82132801E";
const phone: BootedDevice = {
  platform: "ios",
  type: "physical",
  name: undefined,
  displayName: "Sergey Phone",
  address: DeviceId.parse(UDID),
  state: "booted",
};

const fakePhone = (locked: boolean, source: string) => {
  const calls: string[] = [];
  const port: PhonePageSource = {
    isLocked: (udid) => {
      calls.push(`isLocked ${udid}`);
      return Promise.resolve(locked);
    },
    pageSource: (udid) => {
      calls.push(`pageSource ${udid}`);
      return Promise.resolve(source);
    },
  };
  return { calls, reader: new IosUiTreeReader(port) };
};

const failureOf = async (run: () => Promise<unknown>): Promise<DomainError> => {
  try {
    await run();
  } catch (error) {
    if (error instanceof DomainError) return error;
    throw error;
  }
  throw new Error("expected a DomainError");
};

describe("IosUiTreeReader", () => {
  it("checks the lock, then returns the tree built from the page source", async () => {
    const { calls, reader } = fakePhone(false, textFieldPageSource());
    const tree = await reader.read(phone);
    expect(tree.screenSize).toEqual({ width: 320, height: 693 });
    expect(calls).toEqual([`isLocked ${UDID}`, `pageSource ${UDID}`]);
  });

  it("refuses a locked phone with the unlock-by-hand hint and requests no page source", async () => {
    const { calls, reader } = fakePhone(true, textFieldPageSource());
    const error = await failureOf(() => reader.read(phone));
    expect(error.code).toBe("UI_DUMP_FAILED");
    expect(error.hint).toBe("The iPhone is locked; unlock it by hand. This server never types a passcode.");
    expect(calls).toEqual([`isLocked ${UDID}`]);
  });

  it("reports an unreadable page source as UI_DUMP_FAILED with a try-again hint", async () => {
    const { reader } = fakePhone(false, "<html/>");
    const error = await failureOf(() => reader.read(phone));
    expect(error.code).toBe("UI_DUMP_FAILED");
    expect(error.hint).toMatch(/Try ui_dump again/);
  });
});
