/** Both group sheets have a search field, so both have to lift for the keyboard. */
import React from "react";
import { act, create, type ReactTestInstance, type ReactTestRenderer } from "react-test-renderer";

jest.mock("react-native", () => require("../../../features/auth/__tests__/support/rn").reactNative());
jest.mock("react-native-safe-area-context", () => {
  const insets = { top: 59, bottom: 34, left: 0, right: 0 };
  return { useSafeAreaInsets: () => insets };
});
jest.mock("../../../theme", () => require("../../../features/auth/__tests__/support/rn").theme());
jest.mock("expo-image-picker", () => ({}));
jest.mock("@tanstack/react-query", () => ({
  useQuery: () => ({ data: undefined, isLoading: false, refetch: jest.fn() }),
  useQueryClient: () => ({ invalidateQueries: jest.fn() }),
}));
jest.mock("../../../components/ui", () => require("../../../features/auth/__tests__/support/rn").uiKit());
jest.mock("@/components/ui", () => require("../../../features/auth/__tests__/support/rn").uiKit(), {
  virtual: true,
});
jest.mock("../../../lib/imageUtils", () => ({ getS3ImageUrl: () => null }));
jest.mock("../../../lib/queryKeys", () => ({
  queryKeys: { chats: { groupMembers: () => [] }, friends: { list: [] } },
}));
jest.mock("../../../lib/timing", () => ({ useDebouncedValue: (v: unknown) => v }));
jest.mock("../../../lib/lists/trainerListUtils", () => ({ flatListKeyExtractor: () => "" }));
jest.mock("../../../features/home/api/homeApi", () => ({ fetchFriends: jest.fn() }));
jest.mock("../../../features/chats/api/chatActionsApi", () => ({}));
jest.mock("../../../features/chats/lib/chatMediaUpload", () => ({}));

import { GroupMembersSheet } from "../../../features/chats/components/GroupMembersSheet";

let tree!: ReactTestRenderer;
beforeAll(() => {
  act(() => {
    tree = create(
      React.createElement(GroupMembersSheet, {
        visible: true,
        conversationId: "c1",
        groupName: "Group",
        currentUserId: "u1",
        onClose: () => undefined,
        onLeftGroup: () => undefined,
      })
    );
  });
});
afterAll(() => act(() => tree.unmount()));

const isLifted = (node: ReactTestInstance) => {
  for (let n = node.parent; n; n = n.parent) {
    if ((n.type as unknown) === "KeyboardAvoidingView") return true;
  }
  return false;
};
const field = (placeholder: string) =>
  tree.root.find((n) => (n.type as unknown) === "TextInput" && n.props.placeholder === placeholder);

it.each(["Search members...", "Search friends..."])("lifts the sheet with %s", (placeholder) => {
  expect(isLifted(field(placeholder))).toBe(true);
});

it("leaves Exit group at the foot of the sheet, not on top of the search results", () => {
  const exit = tree.root.find(
    (n) => (n.type as unknown) === "Text" && n.props.children === "Exit group"
  );
  expect(isLifted(exit)).toBe(false);
});

it("closes the invite sheet, not the whole group sheet, on Android back", () => {
  const modals = () => tree.root.findAll((n) => (n.type as unknown) === "Modal");
  act(() => {
    tree.root
      .find((n) => (n.type as unknown) === "Pressable" && n.findAll((c) => c.props.children === "Add members").length > 0)
      .props.onPress();
  });
  expect(modals()[1]!.props.visible).toBe(true);
  act(() => modals()[1]!.props.onRequestClose?.());
  expect(modals()[1]!.props.visible).toBe(false);
});
