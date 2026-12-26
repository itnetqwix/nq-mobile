/** Every money figure in the breakdown carries its currency, the hourly rate included. */
import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";

jest.mock("react-native", () => require("../../auth/__tests__/support/rn").reactNative());
jest.mock("../../../theme", () => ({
  ...require("../../auth/__tests__/support/rn").theme(),
  useStaticStyles: () => ({}),
}));
const mockValues: Record<string, unknown>[] = [];
jest.mock(
  "@/i18n/useAppTranslation",
  () => ({
    useAppTranslation: () => ({
      t: (key: string, values?: Record<string, unknown>) => {
        if (values) mockValues.push(values);
        return key;
      },
    }),
  }),
  { virtual: true }
);
jest.mock("../../../lib/intl", () => ({
  useActiveCurrency: (c: string) => c,
  useCurrencyFormatter: () => (amount: number) => "USD " + amount,
}));
jest.mock("@/components/ui", () => ({ Icon: () => null }), { virtual: true });
jest.mock("../../../components/ui", () => ({ Icon: () => null }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

import { PricingBreakdownSummary } from "../PricingBreakdownSummary";

it("shows the hourly figure of the lesson line as money", () => {
  let tree!: ReactTestRenderer;
  act(() => {
    tree = create(
      React.createElement(PricingBreakdownSummary, { sessionSubtotal: 20, durationMinutes: 30 })
    );
  });
  expect(tree.toJSON()).toBeTruthy();
  expect(mockValues).toContainEqual({ minutes: 30, hourly: "USD 40" });
});
