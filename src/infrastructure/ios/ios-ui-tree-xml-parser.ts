import { SaxesParser } from "saxes";
import type { UiElement, UiTree } from "../../domain/ui/ui-tree.js";

export type IosUiTreeOutcome =
  | { kind: "tree"; tree: UiTree }
  | { kind: "not-a-ui-tree" };

const APPLICATION = "XCUIElementTypeApplication";
const KEYBOARD = "XCUIElementTypeKeyboard";
// Never captured on a phone (probe doc); the name comes from Appium's documentation.
const SECURE_FIELD = "XCUIElementTypeSecureTextField";
const TEXT_INPUTS = new Set([
  "XCUIElementTypeTextField",
  "XCUIElementTypeSearchField",
  "XCUIElementTypeTextView",
  SECURE_FIELD,
]);

const points = (value: string | undefined): number | undefined => {
  if (value === undefined || !/^-?\d+(\.\d+)?$/.test(value)) return undefined;
  return Number(value);
};

export function parseIosUiTree(xml: string): IosUiTreeOutcome {
  const parser = new SaxesParser();
  const elements: UiElement[] = [];
  let screenSize: UiTree["screenSize"] | undefined;
  let sawRoot = false;
  let keyboardUp = false;
  let valid = true;

  parser.on("error", () => {
    valid = false;
  });
  parser.on("opentag", (tag) => {
    if (tag.name === "AppiumAUT") {
      sawRoot = true;
      return;
    }
    if (!tag.name.startsWith("XCUIElementType")) return;
    const { x, y, width, height } = {
      x: points(tag.attributes["x"]),
      y: points(tag.attributes["y"]),
      width: points(tag.attributes["width"]),
      height: points(tag.attributes["height"]),
    };
    if (x === undefined || y === undefined || width === undefined || height === undefined) {
      valid = false;
      return;
    }
    if (tag.name === APPLICATION) screenSize = { width, height };
    // visible="false" marks covered or off-page elements, e.g. the Settings rows under the search
    // overlay (text-field fixture line 62); see docs/smoke/horizon-33-ios-page-source-probe.md.
    if (tag.attributes["visible"] !== "true") return;
    if (tag.name === KEYBOARD) keyboardUp = true;
    elements.push({
      bounds: { left: x, top: y, right: x + width, bottom: y + height },
      text: tag.attributes["label"] ?? tag.attributes["value"] ?? "",
      type: tag.name,
      id: tag.attributes["name"] ?? "",
      password: tag.name === SECURE_FIELD,
    });
  });

  try {
    parser.write(xml).close();
  } catch {
    return { kind: "not-a-ui-tree" };
  }
  if (!valid || !sawRoot || screenSize === undefined) return { kind: "not-a-ui-tree" };

  return {
    kind: "tree",
    tree: {
      screenSize,
      elements: elements.map((element) => ({
        ...element,
        focused: keyboardUp && TEXT_INPUTS.has(element.type),
      })),
    },
  };
}

export function iosBundleIdOf(xml: string): string | null {
  const parser = new SaxesParser();
  let bundleId: string | null = null;
  parser.on("error", () => undefined);
  parser.on("opentag", (tag) => {
    if (tag.name === APPLICATION && bundleId === null) bundleId = tag.attributes["bundleId"] || null;
  });
  try {
    parser.write(xml).close();
  } catch {
    return bundleId;
  }
  return bundleId;
}
