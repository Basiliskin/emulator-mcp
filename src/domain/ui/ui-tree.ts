export interface Bounds {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

export interface UiElement {
  readonly bounds: Bounds;
  readonly text: string;
  readonly type: string;
  readonly id: string;
}

export interface UiTree {
  readonly screenSize: { readonly width: number; readonly height: number };
  readonly elements: readonly UiElement[];
}
