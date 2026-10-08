import { describe, expect, it } from "vitest";
import { DeviceId } from "../../domain/device/device-id.js";
import type { BootedDevice } from "../../domain/device/device.js";
import { DomainError } from "../../domain/shared/errors.js";
import {
  homePageSource,
  textFieldPageSource,
} from "./appium-page-source-fixture.js";
import { IosForegroundAppReader } from "./ios-foreground-app-reader.js";
import type { PhonePageSource } from "./ios-ui-tree-reader.js";

const UDID = "00008110-000C65C82132801E";
const phone: BootedDevice = {
  platform: "ios",
  type: "physical",
  name: undefined,
  displayName: "Sergey Phone",
  address: DeviceId.parse(UDID),
  state: "booted",
};

const readerOver = (locked: boolean, source: string) => {
  const port: PhonePageSource = {
    isLocked: () => Promise.resolve(locked),
    pageSource: () => Promise.resolve(source),
  };
  return new IosForegroundAppReader(port);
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

describe("IosForegroundAppReader", () => {
  it("returns the springboard bundle id for the home screen, with no activity", async () => {
    expect(await readerOver(false, homePageSource()).read(phone)).toEqual({
      package: "com.apple.springboard",
      activity: null,
    });
  });

  it("returns the Settings bundle id for the text-field screen, with no activity", async () => {
    expect(await readerOver(false, textFieldPageSource()).read(phone)).toEqual({
      package: "com.apple.Preferences",
      activity: null,
    });
  });

  it("returns null, not an error, when the application has no bundle id", async () => {
    const source = homePageSource().replace(/ bundleId="[^"]*"/, "");
    expect(await readerOver(false, source).read(phone)).toBeNull();
  });

  it("refuses a locked phone with UI_DUMP_FAILED and the unlock hint", async () => {
    const error = await failureOf(() =>
      readerOver(true, homePageSource()).read(phone),
    );
    expect(error.code).toBe("UI_DUMP_FAILED");
    expect(error.hint).toContain("unlock it by hand");
  });

  it("reports a page source that is not a UI tree as UI_DUMP_FAILED with the restart hint", async () => {
    const error = await failureOf(() =>
      readerOver(false, "<html/>").read(phone),
    );
    expect(error.code).toBe("UI_DUMP_FAILED");
    expect(error.hint).toContain("restart the Appium session");
  });

  it("lets APPIUM_UNAVAILABLE from the session through unchanged", async () => {
    const unavailable = new DomainError(
      "APPIUM_UNAVAILABLE",
      "Appium is down",
      "Start Appium.",
    );
    const port: PhonePageSource = {
      isLocked: () => Promise.reject(unavailable),
      pageSource: () => Promise.resolve(homePageSource()),
    };
    const error = await failureOf(() =>
      new IosForegroundAppReader(port).read(phone),
    );
    expect(error).toBe(unavailable);
  });
});
