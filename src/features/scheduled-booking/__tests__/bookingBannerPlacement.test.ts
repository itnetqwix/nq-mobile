/** A refused booking must be said where it can be seen, not above the scrolled part of a long step. */
import React from "react";
import { act, create, type ReactTestInstance, type ReactTestRenderer } from "react-test-renderer";

jest.mock("react-native", () => require("../../auth/__tests__/support/rn").reactNative());
jest.mock("react-native-reanimated", () => ({
  __esModule: true,
  default: { View: require("../../auth/__tests__/support/rn").host("View") },
  cancelAnimation: jest.fn(),
  useAnimatedStyle: () => ({}),
  useSharedValue: (value: number) => ({ value }),
  withRepeat: jest.fn(),
  withTiming: jest.fn(),
}));
jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0 }),
}));
jest.mock("../../../theme", () => require("../../auth/__tests__/support/rn").theme());
jest.mock("../../../lib/haptics", () => ({ haptics: {} }));
jest.mock("../../../lib/a11y/useReduceMotion", () => ({ useReduceMotion: () => true }));
jest.mock("@/i18n/useAppTranslation", () => require("../../auth/__tests__/support/rn").i18n(), {
  virtual: true,
});
jest.mock("../../../lib/keyboard", () => ({
  keyboardAvoidingBehavior: () => "padding",
  useKeyboardScrollPadding: () => 0,
}));
jest.mock("../../../lib/ui/useOverlaySheetStyles", () => ({
  pageSheetKeyboardOffset: () => 0,
  pageSheetPaddingTop: () => 0,
}));
jest.mock("../../booking-core", () => ({
  WizardHeader: () => null,
  WizardStepClips: () => null,
  WizardStepPayment: () => null,
}));
jest.mock("../../booking-core/components/WizardStepClips", () => ({
  WizardClipsContinueButton: () => null,
}));
jest.mock("../../../navigation/navigationRef", () => ({}));
jest.mock("../components/ScheduleStepChrome", () => ({
  ScheduleActionFooterView: () => null,
  ScheduleFooterSlotContext: { Provider: ({ children }: { children: unknown }) => children },
  ScheduleInlineBanner: require("../../auth/__tests__/support/rn").host("Banner"),
}));
jest.mock("../components/BookingConfirmedView", () => ({ BookingConfirmedView: () => null }));
jest.mock("../steps/ScheduleStepConfirm", () => ({ ScheduleStepConfirm: () => null }));
jest.mock("../steps/ScheduleStepDateTime", () => ({ ScheduleStepDateTime: () => null }));
jest.mock("../steps/ScheduleStepPromo", () => ({ ScheduleStepPromo: () => null }));
jest.mock("../../booking/RecordingCheckoutToggle", () => ({ RecordingCheckoutToggle: () => null }));
jest.mock("../../packages/PackageCreditBanner", () => ({ PackageCreditBanner: () => null }));
jest.mock("../useScheduledBookingWizard", () => ({
  useScheduledBookingWizard: () => ({
    step: "confirm",
    bannerMessage: "You already have a session during this time",
    bannerTone: "error",
    dayAvailabilityQuery: {},
    selectedClipIds: [],
  }),
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

import { ScheduledBookingWizardModal } from "../ScheduledBookingWizardModal";

it("keeps the error banner out of the scrolling part", () => {
  let tree!: ReactTestRenderer;
  act(() => {
    tree = create(
      React.createElement(ScheduledBookingWizardModal, {
        visible: true,
        trainer: { _id: "t1" },
        onDismiss: () => {},
      })
    );
  });
  const banner = tree.root.find((n) => (n.type as unknown) === "Banner");
  const inside: string[] = [];
  for (let p: ReactTestInstance | null = banner.parent; p; p = p.parent) inside.push(String(p.type));
  expect(inside).not.toContain("ScrollView");
  act(() => tree.unmount());
});
