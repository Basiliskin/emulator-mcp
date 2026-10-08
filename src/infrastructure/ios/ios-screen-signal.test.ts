import { describe, expect, it } from "vitest";
import {
  screenChanged,
  screenSignalOf,
} from "../../domain/screen/screen-signal.js";
import type { UiTree } from "../../domain/ui/ui-tree.js";
import {
  homePageSource,
  textFieldPageSource,
} from "./appium-page-source-fixture.js";
import { parseIosUiTree } from "./ios-ui-tree-xml-parser.js";

const iosTree = (xml: string): UiTree => {
  const outcome = parseIosUiTree(xml);
  if (outcome.kind !== "tree") throw new Error("fixture is not a UI tree");
  return outcome.tree;
};

describe("screen signal on an iPhone status bar", () => {
  const home = homePageSource();

  it("ignores a changed clock and battery value", () => {
    const later = home
      .replace(
        'value="09:32" name="09:32" label="09:32"',
        'value="09:33" name="09:33" label="09:33"',
      )
      .replace(/100% battery power/g, "99% battery power");
    expect(later).not.toBe(home);
    expect(screenSignalOf(iosTree(later))).toBe(screenSignalOf(iosTree(home)));
  });

  it("still differs when an icon label outside the status bar changes", () => {
    const changed = home.replace(/label="Settings"/, 'label="Preferences"');
    expect(changed).not.toBe(home);
    expect(
      screenChanged(
        screenSignalOf(iosTree(home)),
        screenSignalOf(iosTree(changed)),
      ),
    ).toBe(true);
  });

  it("differs between two different screens", () => {
    expect(
      screenChanged(
        screenSignalOf(iosTree(home)),
        screenSignalOf(iosTree(textFieldPageSource())),
      ),
    ).toBe(true);
  });
});
