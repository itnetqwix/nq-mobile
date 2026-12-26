/** Points sits inside the wallet shell: it names itself in the header and has one way back. */
import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";

jest.mock("react-native", () => require("../../auth/__tests__/support/rn").reactNative());
const mockSetOptions = jest.fn();
jest.mock("@react-navigation/native", () => {
  const parent = { setOptions: (o: unknown) => mockSetOptions(o) };
  const navigation = { getParent: () => parent };
  return { useNavigation: () => navigation };
});
jest.mock("@tanstack/react-query", () => ({
  useQueryClient: () => ({ invalidateQueries: jest.fn() }),
  useQuery: () => ({ data: undefined, isLoading: true, isRefetching: false, refetch: jest.fn() }),
  useInfiniteQuery: () => ({ data: undefined, isRefetching: false, refetch: jest.fn() }),
  useMutation: () => ({ mutate: jest.fn(), isPending: false }),
}));
jest.mock("@/i18n/useAppTranslation", () => require("../../auth/__tests__/support/rn").i18n());
jest.mock("../../../components/ui", () => ({
  Button: () => null,
  Card: ({ children }: { children: unknown }) => children,
  MorphRefreshHeader: () => null,
}));
jest.mock("../../../lib/motion/FadeInView", () => ({
  FadeInView: ({ children }: { children: unknown }) => children,
  CountUpText: () => null,
}));
jest.mock("../../../lib/refresh/useMorphRefreshBundle", () => ({
  useMorphRefreshBundle: () => ({ headerProps: {} }),
}));
jest.mock("../../../lib/queryKeys", () => ({
  queryKeys: { points: { balance: [], catalog: [], ledgerFiltered: () => [] }, wallet: {} },
}));
jest.mock("../../../lib/http/getApiErrorMessage", () => ({ getApiErrorMessage: () => "" }));
jest.mock("../../../theme", () => require("../../auth/__tests__/support/rn").theme());
jest.mock("../../../navigation/useFloatingTabBarBottomInset", () => ({
  useFloatingTabBarBottomInset: () => 0,
}));
jest.mock("../api/pointsApi", () => ({}));
jest.mock("../hooks/usePointsFeatures", () => ({
  usePointsFeatures: () => ({ ready: true, master: true, hub: true }),
}));

import { PointsActivityScreen } from "../screens/PointsActivityScreen";

it("titles the shell header Points and draws no second back control", () => {
  const navigation = { goBack: jest.fn() };
  let tree!: ReactTestRenderer;
  act(() => {
    tree = create(
      React.createElement(PointsActivityScreen, { navigation, route: {} } as never)
    );
  });
  const texts = tree.root
    .findAll((n) => (n.type as unknown) === "Text")
    .map((n) => [n.props.children].flat().join(""));
  expect(texts.join(" ")).not.toContain("common.back");
  expect(mockSetOptions).toHaveBeenCalledWith({ title: "points.title" });
});
