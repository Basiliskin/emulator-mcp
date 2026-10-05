import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { UiElement, UiTree } from "../../domain/ui/ui-tree.js";
import { parseUiTree } from "./ui-tree-xml-parser.js";

const capture = (screen: string): string =>
  readFileSync(
    new URL(
      `./__fixtures__/uiautomator-cat.${screen}.stdout.txt`,
      import.meta.url,
    ),
    "utf8",
  );

const treeOf = (xml: string): UiTree => {
  const outcome = parseUiTree(xml);
  if (outcome.kind !== "tree") throw new Error("expected a UI tree");
  return outcome.tree;
};

const hierarchy = (...nodes: string[]): string =>
  `<?xml version='1.0' encoding='UTF-8' standalone='yes' ?><hierarchy rotation="0">${nodes.join("")}</hierarchy>`;

const node = (attributes: string): string => `<node ${attributes} />`;

const rootNode = node('bounds="[0,0][1080,2400]"');

const onlyElement = (xml: string): UiElement => {
  const element = treeOf(xml).elements[1];
  if (element === undefined) throw new Error("expected a second element");
  return element;
};

describe("parseUiTree on recorded Captures", () => {
  const tapTarget = treeOf(capture("success-tap-target"));

  it("reads the Screen Size from the root node bounds", () => {
    expect(tapTarget.screenSize).toEqual({ width: 1080, height: 2400 });
  });

  it("gives the Tap me button and the first row with their bounds", () => {
    const tapMe = tapTarget.elements.find((e) => e.text === "Tap me");
    const row1 = tapTarget.elements.find((e) => e.text === "Row 1");
    expect(tapMe?.bounds).toEqual({ left: 0, top: 210, right: 420, bottom: 336 });
    expect(tapMe?.type).toBe("android.widget.Button");
    expect(row1?.bounds).toEqual({ left: 0, top: 407, right: 1080, bottom: 617 });
  });

  it("keeps every node in document order, root first", () => {
    expect(tapTarget.elements).toHaveLength(21);
    expect(tapTarget.elements[0]?.bounds).toEqual({
      left: 0,
      top: 0,
      right: 1080,
      bottom: 2400,
    });
    expect(tapTarget.elements[0]?.type).toBe("android.widget.FrameLayout");
  });

  it("gives every element exactly bounds, text, type, id, focused and password, with whole-number bounds", () => {
    for (const screen of [
      "success-tap-target",
      "success-settings",
      "success-escapes",
      "success-heavy",
    ]) {
      for (const element of treeOf(capture(screen)).elements) {
        expect(Object.keys(element).sort()).toEqual([
          "bounds",
          "focused",
          "id",
          "password",
          "text",
          "type",
        ]);
        expect(Object.keys(element.bounds)).toEqual([
          "left",
          "top",
          "right",
          "bottom",
        ]);
        for (const value of Object.values(element.bounds)) {
          expect(Number.isInteger(value)).toBe(true);
        }
      }
    }
  });

  it("gives system resource ids on the tap-target screen", () => {
    expect(tapTarget.elements.map((e) => e.id)).toContain("android:id/content");
  });

  it("gives named resource ids from the Settings screen", () => {
    const settings = treeOf(capture("success-settings"));
    expect(settings.elements).toHaveLength(78);
    expect(settings.elements.map((e) => e.id)).toContain(
      "com.android.settings:id/recycler_view",
    );
  });

  it("gives the typed text back with the quote, ampersand and angle brackets restored", () => {
    const escapes = treeOf(capture("success-escapes"));
    expect(escapes.elements).toHaveLength(7);
    expect(escapes.elements.map((e) => e.text)).toContain('say "hi" A&B <tag>');
  });

  it("gives the recorded element count on the heavy screen", () => {
    const heavy = treeOf(capture("success-heavy"));
    expect(heavy.elements).toHaveLength(90);
    expect(heavy.screenSize).toEqual({ width: 1080, height: 2400 });
  });

  it("reads inverted bounds as they come", () => {
    const inverted = treeOf(capture("success-heavy")).elements.filter(
      (e) => e.bounds.bottom < e.bounds.top,
    );
    expect(inverted.length).toBeGreaterThan(0);
  });
});

describe("parseUiTree text decoding", () => {
  it("decodes a decimal character reference (synthetic)", () => {
    expect(
      onlyElement(hierarchy(rootNode, node('text="a&#10;b" bounds="[0,0][1,1]"')))
        .text,
    ).toBe("a\nb");
  });

  it("decodes a hex character reference (synthetic)", () => {
    expect(
      onlyElement(hierarchy(rootNode, node('text="&#x41;" bounds="[0,0][1,1]"')))
        .text,
    ).toBe("A");
  });

  it("reads non-ASCII text (synthetic)", () => {
    expect(
      onlyElement(hierarchy(rootNode, node('text="Привет 日本語 😀" bounds="[0,0][1,1]"')))
        .text,
    ).toBe("Привет 日本語 😀");
  });

  it("reads a single-quoted attribute holding a double quote (synthetic)", () => {
    expect(
      onlyElement(hierarchy(rootNode, node(`text='say "hi"' bounds="[0,0][1,1]"`)))
        .text,
    ).toBe('say "hi"');
  });

  it("decodes only once, so &amp;lt; gives &lt; (synthetic)", () => {
    expect(
      onlyElement(hierarchy(rootNode, node('text="&amp;lt;" bounds="[0,0][1,1]"')))
        .text,
    ).toBe("&lt;");
  });

  it("reads negative bounds (synthetic)", () => {
    expect(
      onlyElement(hierarchy(rootNode, node('bounds="[-10,-20][30,40]"'))).bounds,
    ).toEqual({ left: -10, top: -20, right: 30, bottom: 40 });
  });

  it("gives empty strings for missing text, class and resource-id (synthetic)", () => {
    expect(onlyElement(hierarchy(rootNode, node('bounds="[0,0][1,1]"')))).toEqual({
      bounds: { left: 0, top: 0, right: 1, bottom: 1 },
      text: "",
      type: "",
      id: "",
      focused: false,
      password: false,
    });
  });

  it("reads the focused and password flags (synthetic)", () => {
    const flagged = onlyElement(hierarchy(rootNode, node('bounds="[0,0][1,1]" focused="true" password="true"')));
    expect(flagged).toMatchObject({ focused: true, password: true });
    const plain = onlyElement(hierarchy(rootNode, node('bounds="[0,0][1,1]" focused="false" password="false"')));
    expect(plain).toMatchObject({ focused: false, password: false });
  });
});

describe("parseUiTree on input that is not a UI tree", () => {
  const marker = "SECRET-MARKER-1234";
  const notATree = { kind: "not-a-ui-tree" };

  it.each([
    ["an empty string", ""],
    ["a non-XML string", `ERROR: could not get idle state ${marker}`],
    ["XML with no hierarchy root", `<?xml version='1.0' ?><root>${marker}</root>`],
    ["the device's cat error line", "cat: /sdcard/x.xml: No such file or directory"],
    ["XML cut in the middle of a node", hierarchy(rootNode).slice(0, 120)],
    ["a node with no bounds", hierarchy(node('text="x"'))],
    ["a node with malformed bounds", hierarchy(node('bounds="[0,0]"'))],
  ])("gives the not-a-UI-tree outcome for %s", (_name, input) => {
    expect(parseUiTree(input)).toEqual(notATree);
  });

  it("carries none of the input text in the outcome", () => {
    expect(JSON.stringify(parseUiTree(`junk ${marker}`))).not.toContain(marker);
  });

  it("gives an empty element list and a 0x0 Screen Size for a hierarchy with no nodes", () => {
    expect(treeOf(hierarchy())).toEqual({
      screenSize: { width: 0, height: 0 },
      elements: [],
    });
  });
});
