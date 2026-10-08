import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { AppId } from "../../domain/app/app-id.js";
import { DeviceId } from "../../domain/device/device-id.js";
import type { BootedDevice } from "../../domain/device/device.js";
import { DomainError } from "../../domain/shared/errors.js";
import { AppiumSession } from "./appium-session.js";
import { IosAppInspector } from "./ios-app-inspector.js";

const UDID = "00008110-000C65C82132801E";
const phone: BootedDevice = {
  platform: "ios",
  type: "physical",
  name: undefined,
  displayName: "Sergey Phone",
  address: DeviceId.parse(UDID),
  state: "booted",
};
const APP = AppId.parse("com.apple.Preferences");

const inspectorAnswering = (answer: { versionName?: string } | undefined | Error) => {
  const calls: unknown[][] = [];
  const inspector = new IosAppInspector({
    appDetails: (...args) => {
      calls.push(args);
      return answer instanceof Error ? Promise.reject(answer) : Promise.resolve(answer);
    },
  });
  return { inspector, calls };
};

describe("IosAppInspector", () => {
  it("passes the UDID and the bundle id and reports the version name", async () => {
    const { inspector, calls } = inspectorAnswering({ versionName: "26.6.2" });
    expect(await inspector.inspect(phone, APP)).toStrictEqual({ versionName: "26.6.2" });
    expect(calls).toEqual([[UDID, "com.apple.Preferences"]]);
  });

  it("returns an empty details object, with no keys, for an installed app with no readable version", async () => {
    const { inspector } = inspectorAnswering({});
    const details = await inspector.inspect(phone, APP);
    expect(details).toStrictEqual({});
    expect(Object.keys(details ?? { missing: true })).toEqual([]);
  });

  it("returns undefined for an app that is not installed", async () => {
    const { inspector } = inspectorAnswering(undefined);
    expect(await inspector.inspect(phone, APP)).toBeUndefined();
  });

  it("lets APP_CONTROL_FAILED through instead of reporting not installed", async () => {
    const error = new DomainError("APP_CONTROL_FAILED", "Appium could not answer the request");
    const { inspector } = inspectorAnswering(error);
    await expect(inspector.inspect(phone, APP)).rejects.toMatchObject({ code: "APP_CONTROL_FAILED" });
  });

  it("lets APPIUM_UNAVAILABLE through unchanged", async () => {
    const error = new DomainError("APPIUM_UNAVAILABLE", "Appium did not answer");
    const { inspector } = inspectorAnswering(error);
    await expect(inspector.inspect(phone, APP)).rejects.toMatchObject({ code: "APPIUM_UNAVAILABLE" });
  });
});

describe("IosAppInspector over recorded listApps replies", () => {
  const recorded = (name: string): unknown =>
    JSON.parse(readFileSync(new URL(`./__fixtures__/list-apps.${name}.json`, import.meta.url), "utf8"));

  const inspectorReplying = (lists: unknown[]) => {
    const replies = [{ value: { sessionId: "s1", capabilities: {} } }, ...lists];
    const session = new AppiumSession(
      () => Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(replies.shift()) }),
      () => ({ url: "http://127.0.0.1:4723", teamId: "ABCDE12345", wdaBundleId: "com.example.WDA" }),
    );
    return new IosAppInspector(session);
  };

  it("reads the version of a user app from the recorded user list", async () => {
    const inspector = inspectorReplying([recorded("user")]);
    expect(await inspector.inspect(phone, AppId.parse("net.osmand.maps"))).toStrictEqual({ versionName: "5.4.3" });
  });

  it("reads the version of a system app from the recorded system list", async () => {
    const inspector = inspectorReplying([{ value: {} }, recorded("system")]);
    expect(await inspector.inspect(phone, APP)).toStrictEqual({ versionName: "1" });
  });

  it("reports an id missing from both recorded lists as not installed", async () => {
    const inspector = inspectorReplying([recorded("user"), recorded("system")]);
    expect(await inspector.inspect(phone, AppId.parse("com.example.notinstalled"))).toBeUndefined();
  });
});
