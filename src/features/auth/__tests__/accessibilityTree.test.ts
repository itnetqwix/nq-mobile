/**
 * F2: a tap-to-dismiss wrapper must not be an accessibility element, or iOS VoiceOver reads the
 * whole screen as one item and no field or button can be focused.
 */
import React from "react";
import TestRenderer, { act } from "react-test-renderer";

jest.mock("react-native", () => require("./support/rn").reactNative());
jest.mock("../../../theme", () => require("./support/rn").theme());
jest.mock("@/i18n/useAppTranslation", () => require("./support/rn").i18n(), { virtual: true });
jest.mock("@react-navigation/native", () => ({ useNavigation: () => ({}) }));
jest.mock("@react-navigation/elements", () => ({
  HeaderHeightContext: require("react").createContext(undefined),
}));
jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock("../../../lib/keyboard", () => ({
  computeScrollKeyboardPadding: () => 0,
  keyboardAvoidingBehavior: () => undefined,
  keyboardScrollExtraInset: () => 0,
  useKeyboardSheetInsets: () => ({ keyboardOpen: false, keyboardHeight: 0 }),
}));
jest.mock("../../../lib/refresh/useMorphRefreshBundle", () => ({
  useMorphRefreshBundle: () => ({}),
}));
jest.mock("../../../navigation/useFloatingTabBarBottomInset", () => ({
  useFloatingTabBarBottomInset: () => 0,
}));
jest.mock("../../../navigation/TabBarScrollContext", () => ({ useTabBarOverlayInset: () => null }));
jest.mock("../../../components/ui/MorphRefreshHeader", () => ({ MorphRefreshHeader: () => null }));
jest.mock("../../../components/ui/Icon", () => ({ Icon: () => null }));
jest.mock("@/components/ui", () => require("./support/rn").uiKit(), { virtual: true });
jest.mock("../../../lib/haptics", () => ({ haptics: {} }));
jest.mock("expo-image", () => ({ Image: () => null }), { virtual: true });

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

import { ScreenContainer } from "../../../components/ui/ScreenContainer";
import {
  DEFAULT_PHONE_COUNTRY,
  PhoneCountryInput,
} from "../components/PhoneCountryInput";
import { MonthYearDobField } from "../../../components/ui/MonthYearDobField";

function render(element: React.ReactElement) {
  let tree!: TestRenderer.ReactTestRenderer;
  act(() => {
    tree = TestRenderer.create(element);
  });
  return tree;
}

describe("accessibility tree", () => {
  it("ScreenContainer's keyboard-dismiss wrapper stays out of the accessibility tree", () => {
    const tree = render(
      React.createElement(
        ScreenContainer,
        { dismissKeyboardOnTap: true },
        React.createElement("Field")
      )
    );
    const wrapper = tree.root.findByType("Pressable" as never);
    expect(wrapper.props.accessible).toBe(false);
  });

  it("country picker backdrop and sheet let VoiceOver reach each country row", () => {
    const tree = render(
      React.createElement(PhoneCountryInput, {
        label: "Phone",
        country: DEFAULT_PHONE_COUNTRY,
        nationalNumber: "",
        onChangeCountry: () => undefined,
        onChangeNational: () => undefined,
      })
    );
    const modal = tree.root.findByType("Modal" as never);
    const [backdrop, sheet, ...rows] = modal.findAllByType("Pressable" as never);
    expect(backdrop.props.accessible).toBe(false);
    expect(sheet.props.accessible).toBe(false);
    expect(rows.length).toBeGreaterThan(1);
    expect(rows[0].props.accessibilityRole).toBe("button");
  });

  it("date of birth picker lets VoiceOver reach each month", () => {
    const tree = render(
      React.createElement(MonthYearDobField, { value: "", onChange: () => undefined })
    );
    const chips = tree.root.findAllByType("Pressable" as never);
    act(() => chips[0].props.onPress());
    const modal = tree.root.findByType("Modal" as never);
    const [backdrop, card] = modal.findAllByType("Pressable" as never);
    expect(backdrop.props.accessible).toBe(false);
    expect(card.props.accessible).toBe(false);
  });
});
