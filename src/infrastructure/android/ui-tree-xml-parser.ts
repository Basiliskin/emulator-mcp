import { SaxesParser } from "saxes";
import type { Bounds, UiElement, UiTree } from "../../domain/ui/ui-tree.js";

export type UiTreeOutcome =
  | { kind: "tree"; tree: UiTree }
  | { kind: "not-a-ui-tree" };

const BOUNDS = /^\[(-?\d+),(-?\d+)\]\[(-?\d+),(-?\d+)\]$/;

const parseBounds = (value: string | undefined): Bounds | undefined => {
  const match = BOUNDS.exec(value ?? "");
  if (match === null) return undefined;
  const [left, top, right, bottom] = match.slice(1).map(Number);
  return { left: left!, top: top!, right: right!, bottom: bottom! };
};

export function parseUiTree(xml: string): UiTreeOutcome {
  const parser = new SaxesParser();
  const elements: UiElement[] = [];
  let sawHierarchy = false;
  let valid = true;

  parser.on("error", () => {
    valid = false;
  });
  parser.on("opentag", (tag) => {
    if (tag.name === "hierarchy") {
      sawHierarchy = true;
      return;
    }
    if (tag.name !== "node") return;
    const bounds = parseBounds(tag.attributes["bounds"]);
    if (bounds === undefined) {
      valid = false;
      return;
    }
    elements.push({
      bounds,
      text: tag.attributes["text"] ?? "",
      type: tag.attributes["class"] ?? "",
      id: tag.attributes["resource-id"] ?? "",
      focused: tag.attributes["focused"] === "true",
      password: tag.attributes["password"] === "true",
    });
  });

  try {
    parser.write(xml).close();
  } catch {
    return { kind: "not-a-ui-tree" };
  }
  if (!valid || !sawHierarchy) return { kind: "not-a-ui-tree" };

  const root = elements[0]?.bounds;
  return {
    kind: "tree",
    tree: {
      screenSize: root
        ? { width: root.right - root.left, height: root.bottom - root.top }
        : { width: 0, height: 0 },
      elements,
    },
  };
}
