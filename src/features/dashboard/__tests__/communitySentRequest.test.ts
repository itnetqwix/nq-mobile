/** A request already sent must keep showing as sent once the lists refetch. */
import React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, create, type ReactTestRenderer } from "react-test-renderer";

jest.mock("react-native", () => require("../../auth/__tests__/support/rn").reactNative());
jest.mock("@react-navigation/native", () => ({ useNavigation: () => ({ navigate: jest.fn() }) }));
jest.mock("@shopify/flash-list", () => {
  const React = require("react");
  return {
    FlashList: (props: {
      data: unknown[];
      renderItem: (i: { item: unknown; index: number }) => unknown;
    }) =>
      React.createElement(
        React.Fragment,
        null,
        props.data.map((item, index) =>
          React.createElement(React.Fragment, { key: index }, props.renderItem({ item, index }))
        )
      ),
  };
});
jest.mock("@/i18n/useAppTranslation", () => require("../../auth/__tests__/support/rn").i18n());
jest.mock("../../../components/ui", () => ({
  CommunityCardSkeleton: () => null,
  Icon: () => null,
  ConfirmSheet: () => null,
  EmptyState: () => null,
  ImageWithSkeleton: () => null,
  MorphRefreshScrollSurface: ({ children }: { children: unknown }) =>
    typeof children === "function" ? (children as (a: object) => unknown)({}) : children,
  PressableScale: require("../../auth/__tests__/support/rn").host("Pressable"),
  SearchBar: () => null,
}));
jest.mock("../../../theme", () => {
  const t = require("../../auth/__tests__/support/rn").theme();
  return { ...t, useTheme: () => ({ scheme: "light" }), themedShadow: () => ({}) };
});
jest.mock("../../onboarding/tour", () => ({
  TourTarget: ({ children }: { children: unknown }) => children,
}));
jest.mock("../../../lib/ui/resultPopup", () => ({ showResult: jest.fn() }));
jest.mock("../../../lib/ui/notify", () => ({
  notify: { success: jest.fn(), error: jest.fn(), info: jest.fn() },
}));
jest.mock("../../../lib/timing", () => ({
  useDebouncedValue: (v: unknown) => v,
  SEARCH_API_DEBOUNCE_MS: 0,
}));
jest.mock("../../../lib/lists/flatListPerf", () => ({ FLASHLIST_PERF_DEFAULTS: {} }));
jest.mock("../../../lib/motion/FadeInView", () => ({
  FadeInView: ({ children }: { children: unknown }) => children,
}));
jest.mock("../../../lib/lists/trainerListUtils", () => ({
  flatListKeyExtractor: (m: { _id: string }) => m._id,
}));
jest.mock("../../../lib/imageUtils", () => ({ getS3ImageUrl: () => "" }));
jest.mock("../../../lib/layout/useHorizontalGutter", () => ({ useHorizontalGutter: () => ({}) }));
jest.mock("../../safety/blockContact", () => {
  const none = new Set<string>();
  return { useBlockedIdSet: () => none };
});
jest.mock("../../auth/context/AuthContext", () => {
  const auth = { user: { _id: "me" }, accountType: "Trainee" };
  return { useAuth: () => auth };
});
jest.mock("../hooks/useTrainerOnlineLookup", () => ({
  useTrainerOnlineLookup: () => ({ isTrainerOnline: () => false }),
}));
jest.mock("../../socket/useOnlinePresence", () => ({
  useOnlinePresence: () => ({ isOnline: () => false }),
}));
jest.mock("../lib/communityMemberPresence", () => ({
  isCommunityMemberLive: () => false,
  isCommunityTrainer: () => true,
}));
jest.mock("../../notifications/NotificationContext", () => ({
  NOTIFICATION_TYPES: {},
  useNotifications: () => ({ emitNotification: jest.fn() }),
}));
jest.mock("../../chats/hooks/useChatRoomChrome", () => ({ useChatRoomChrome: jest.fn() }));
jest.mock("../../chats/screens/ChatRoomScreen", () => ({ ChatRoomScreen: () => null }));
jest.mock("../../chats/api/chatActionsApi", () => ({ createOrGetConversation: jest.fn() }));
jest.mock("../../students/components/TraineeProfileModal", () => ({ TraineeProfileModal: () => null }));
jest.mock("../../bookexpert/components/TrainerProfileModal", () => ({ TrainerProfileModal: () => null }));
jest.mock("../../instant-lesson/booking-wizard", () => ({ InstantLessonBookingWizardModal: () => null }));
jest.mock("../../scheduled-booking/ScheduledBookingWizardModal", () => ({
  ScheduledBookingWizardModal: () => null,
}));
jest.mock("../api/communityApi", () => ({
  fetchCommunityUsers: async () => [{ _id: "u2", fullname: "Eli", account_type: "Trainer" }],
}));
// The server's split: /friend-requests is what I received, /sent-friend-requests what I sent.
jest.mock("../../home/api/homeApi", () => ({
  fetchFriends: async () => [],
  fetchFriendRequests: async () => [],
  fetchSentFriendRequests: async () => [{ _id: "r1", receiverId: { _id: "u2" } }],
  postAcceptFriendRequest: jest.fn(),
  postSendFriendRequest: jest.fn(),
  postCancelFriendRequest: jest.fn(),
  postRemoveFriend: jest.fn(),
}));

import { CommunityScreen } from "../screens/CommunityScreen";

const labelled = (tree: ReactTestRenderer, label: string) =>
  tree.root.findAll(
    (n) => (n.type as unknown) === "Pressable" && n.props.accessibilityLabel === label
  );

it("shows a sent request as sent, with a way to withdraw it", async () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  let tree!: ReactTestRenderer;
  await act(async () => {
    tree = create(
      React.createElement(QueryClientProvider, { client }, React.createElement(CommunityScreen))
    );
  });
  for (let i = 0; i < 3; i++) {
    await act(async () => void (await new Promise((r) => setTimeout(r, 5))));
  }
  expect(labelled(tree, "community.cancelRequestA11y").length).toBeGreaterThan(0);
  expect(labelled(tree, "community.connect")).toHaveLength(0);
  act(() => tree.unmount());
});
