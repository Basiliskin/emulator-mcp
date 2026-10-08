import { describe, expect, it } from "vitest";
import { homePageSource, textFieldPageSource } from "./appium-page-source-fixture.js";
import { parseIosUiTree } from "./ios-ui-tree-xml-parser.js";

const treeOf = (xml: string) => {
  const outcome = parseIosUiTree(xml);
  if (outcome.kind !== "tree") throw new Error("expected a tree");
  return outcome.tree;
};

const tinyApp = (inner: string) =>
  `<AppiumAUT><XCUIElementTypeApplication type="XCUIElementTypeApplication" visible="true" x="0" y="0" width="320" height="693">${inner}</XCUIElementTypeApplication></AppiumAUT>`;

describe("parseIosUiTree on the recorded home screen", () => {
  const tree = treeOf(homePageSource());

  it("reads the screen size in points from the application frame", () => {
    expect(tree.screenSize).toEqual({ width: 320, height: 693 });
  });

  it("keeps only visible elements", () => {
    expect(tree.elements).toHaveLength(178);
    expect(tree.elements.some((e) => e.id === "label-view")).toBe(false);
  });

  it("maps a button's type, id, text and bounds", () => {
    expect(tree.elements.find((e) => e.id === "New York, NY")).toMatchObject({
      type: "XCUIElementTypeButton",
      text: "New York, NY",
      bounds: { left: 20, top: 14, right: 126, bottom: 32 },
    });
  });

  it("marks nothing focused without a keyboard", () => {
    expect(tree.elements.some((e) => e.focused)).toBe(false);
  });
});

describe("parseIosUiTree on the recorded search-field screen", () => {
  const tree = treeOf(textFieldPageSource());

  it("maps a static text from its label", () => {
    expect(tree.elements.find((e) => e.type === "XCUIElementTypeStaticText" && e.id === "Developer")).toMatchObject({
      text: "Developer",
      bounds: { left: 16, top: 74, right: 304, bottom: 135 },
    });
  });

  it("marks the search field focused because the keyboard is up, and not password", () => {
    const field = tree.elements.find((e) => e.type === "XCUIElementTypeSearchField");
    expect(field).toMatchObject({
      id: "Search",
      bounds: { left: 16, top: 330, right: 243, bottom: 368 },
      focused: true,
      password: false,
    });
    expect(tree.elements.filter((e) => e.focused)).toHaveLength(1);
  });

  it("keeps the keyboard keys", () => {
    expect(tree.elements.some((e) => e.type === "XCUIElementTypeKey" && e.text === "a")).toBe(true);
  });
});

describe("parseIosUiTree on small documents", () => {
  it("falls back to value when there is no label", () => {
    const tree = treeOf(tinyApp(`<XCUIElementTypeSwitch type="XCUIElementTypeSwitch" value="0" visible="true" x="1" y="2" width="3" height="4"/>`));
    expect(tree.elements[1]?.text).toBe("0");
  });

  it("marks a secure text field as password", () => {
    const tree = treeOf(tinyApp(`<XCUIElementTypeSecureTextField type="XCUIElementTypeSecureTextField" visible="true" x="1" y="2" width="3" height="4"/>`));
    expect(tree.elements[1]?.password).toBe(true);
  });

  it("reports malformed XML as not-a-ui-tree", () => {
    expect(parseIosUiTree("<AppiumAUT><XCUIElementTypeApplication").kind).toBe("not-a-ui-tree");
  });

  it("reports a document with the wrong root as not-a-ui-tree", () => {
    expect(parseIosUiTree('<hierarchy rotation="0"><node bounds="[0,0][1,1]"/></hierarchy>').kind).toBe("not-a-ui-tree");
  });

  it("reports an element with a non-numeric frame as not-a-ui-tree", () => {
    expect(parseIosUiTree(tinyApp(`<XCUIElementTypeOther x="a" y="0" width="1" height="1"/>`)).kind).toBe("not-a-ui-tree");
  });
});
