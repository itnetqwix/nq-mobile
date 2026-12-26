/** HugeiconsIcon drops `style`, so Icon has to apply it itself (margins, flips, overlays). */
import React from "react";
import { act, create } from "react-test-renderer";

jest.mock("react-native", () => ({
  View: (props: { children?: unknown }) => require("react").createElement("View", props, props.children),
}));
// Like the real one, this renderer does nothing with `style`.
jest.mock("@hugeicons/react-native", () => ({
  HugeiconsIcon: () => require("react").createElement("Svg"),
}));
jest.mock("../iconMap", () => ({ ICON_MAP: { star: [] }, FALLBACK_ICON: [] }));

import { Icon } from "../Icon";

it("applies the caller's style around the glyph", () => {
  let tree!: ReturnType<typeof create>;
  const style = { marginRight: 6 };
  act(() => void (tree = create(React.createElement(Icon, { name: "star", style }))));
  const wrapper = tree.root.find((n) => (n.type as unknown) === "View");
  expect(wrapper.props.style).toBe(style);
  expect(wrapper.findAll((n) => (n.type as unknown) === "Svg")).toHaveLength(1);
});

it("adds no extra view to an unstyled icon", () => {
  let tree!: ReturnType<typeof create>;
  act(() => void (tree = create(React.createElement(Icon, { name: "star" }))));
  expect(tree.root.findAll((n) => (n.type as unknown) === "View")).toHaveLength(0);
});
