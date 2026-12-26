import React from "react";
import { act, create } from "react-test-renderer";

jest.mock("react-native", () => {
  const React = require("react");
  const host = (name: string) => (p: { children?: unknown }) => React.createElement(name, p, p.children);
  return {
    ActivityIndicator: host("ActivityIndicator"),
    Image: host("Image"),
    Modal: host("Modal"),
    Pressable: host("Pressable"),
    Text: host("Text"),
    TextInput: host("TextInput"),
    View: host("View"),
    StyleSheet: { absoluteFill: {} },
    FlatList: ({ data, renderItem }: any) =>
      React.createElement("List", null, data.map((item: any) =>
        React.createElement(React.Fragment, { key: item._id }, renderItem({ item })))),
  };
});
jest.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ bottom: 48 }) }));
jest.mock("@tanstack/react-query", () => ({
  useQuery: () => ({
    data: [{ _id: "c1", participants: [{ _id: "p1", fullname: "Sam" }], lastMessage: "NQENC1:abc==" }],
    isLoading: false,
  }),
}));
jest.mock("../../api/chatActionsApi", () => ({}));
jest.mock("../../crypto/chatEncryption", () => ({
  isEncryptedChatContent: (s: string) => s.startsWith("NQENC1:"),
}));
jest.mock("../../../../i18n/useAppTranslation", () => ({ useAppTranslation: () => ({ t: (k: string) => k }) }));
jest.mock("../../../../lib/queryKeys", () => ({ queryKeys: { chats: { conversations: [] } } }));
jest.mock("../../../../lib/timing", () => ({ useDebouncedValue: (v: string) => v, SEARCH_LOCAL_DEBOUNCE_MS: 0 }));
jest.mock("../../../../lib/imageUtils", () => ({ getS3ImageUrl: () => null }));
jest.mock("../../../../lib/haptics", () => ({ haptics: {} }));
jest.mock("../../../../lib/keyboard", () => ({ useKeyboardSheetInsets: () => ({ keyboardOpen: false }) }));
jest.mock("../../../../theme", () => ({ useThemeColors: () => ({}), }));
jest.mock("../../hooks/useChatOverlayStyles", () => ({ useChatOverlayStyles: () => ({ bottomSheet: {} }) }));
jest.mock("@/components/ui", () => ({ Icon: () => null }));
jest.mock("../../../../components/ui/KeyboardLiftView", () => ({
  KeyboardLiftView: (p: { children?: unknown }) => require("react").createElement("Lift", p, p.children),
}));

import { ForwardPickerSheet } from "../ForwardPickerSheet";

function render() {
  let tree!: ReturnType<typeof create>;
  act(() => void (tree = create(React.createElement(ForwardPickerSheet, {
    visible: true, onClose: () => {}, messageId: "m", currentUserId: "me",
  }))));
  return tree;
}
const texts = (tree: ReturnType<typeof create>) =>
  tree.root.findAll((n) => (n.type as unknown) === "Text").map((n) => String(n.props.children));

it("never shows the stored ciphertext marker as a preview", () => {
  const shown = texts(render());
  expect(shown).toContain("chats.encryptedMessagePreview");
  expect(shown.join(" ")).not.toContain("NQENC1");
});

it("keeps the send button above the gesture bar", () => {
  // The button is pinned 14px above the sheet's edge, so the safe area has to be added to that.
  const button = render().root.find(
    (n) => (n.type as unknown) === "Pressable" && n.props.disabled !== undefined
  );
  expect(Object.assign({}, ...[button.props.style].flat()).bottom).toBe(62);
});
