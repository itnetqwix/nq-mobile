/** Large initials need a line at least as tall as the letters, or iOS cuts them in half. */
import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";

jest.mock("react-native", () => require("../../../features/auth/__tests__/support/rn").reactNative());
jest.mock("../../../theme", () => {
  const t = require("../../../features/auth/__tests__/support/rn").theme();
  return { ...t, typography: { labelStrong: { fontSize: 13, lineHeight: 18 } } };
});
jest.mock("../../../lib/profileImage", () => ({
  pickProfileImageKey: () => null,
  resolveProfileImageFallback: () => null,
  resolveProfileImageUrl: () => null,
}));
jest.mock("../ImageWithSkeleton", () => ({ ImageWithSkeleton: () => null }));

import { Avatar } from "../Avatar";

it.each([
  { size: "xl" as const },
  { dimension: 96 },
])("gives initials room for their size %p", (props) => {
  let tree!: ReactTestRenderer;
  act(() => {
    tree = create(React.createElement(Avatar, { name: "Erin Enthusiast", ...props }));
  });
  const text = tree.root.find((n) => (n.type as unknown) === "Text");
  const style = Object.assign({}, ...[text.props.style].flat());
  expect(style.lineHeight).toBeGreaterThanOrEqual(style.fontSize);
});
