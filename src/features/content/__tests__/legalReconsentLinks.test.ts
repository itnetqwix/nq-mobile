/**
 * The gate is a full-screen Modal, so a policy opened by navigating sits underneath it and
 * nothing appears. The document has to be shown inside the gate.
 */
import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";

const navigate = jest.fn();

jest.mock("react-native", () => require("../../auth/__tests__/support/rn").reactNative());
jest.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) }));
jest.mock("@tanstack/react-query", () => ({
  useQuery: () => ({ data: { legal: {} } }),
  useQueryClient: () => ({ invalidateQueries: jest.fn() }),
}));
jest.mock("@/i18n/useAppTranslation", () => require("../../auth/__tests__/support/rn").i18n(), {
  virtual: true,
});
jest.mock("../../../components/ui", () => require("../../auth/__tests__/support/rn").uiKit());
jest.mock("../../../theme", () => require("../../auth/__tests__/support/rn").theme());
jest.mock("../../../navigation/navigationRef", () => ({
  navigationRef: { isReady: () => true, navigate },
}));
jest.mock("../../calling/callRejoinStore", () => ({ useActiveCallLesson: () => null }));
jest.mock("../../auth/context/AuthContext", () => ({
  useAuth: () => ({ status: "signedIn", user: {}, refreshUser: jest.fn() }),
}));
jest.mock("../api/userLegalApi", () => ({
  acceptLegalDocuments: jest.fn(),
  pendingLegalSlugsFromManifest: () => ["terms", "privacy"],
}));
jest.mock("../api/cmsApi", () => ({
  fetchCmsManifest: jest.fn(),
  LEGAL_RECONSENT_SLUGS: ["terms", "privacy"],
}));
jest.mock("../../../lib/legal/legalRecheckEvents", () => ({ onLegalRecheck: () => () => {} }));
jest.mock("../screens/LegalDocumentScreen", () => ({
  LegalDocumentBody: require("../../auth/__tests__/support/rn").host("LegalDocumentBody"),
}));

import { LegalReconsentGate } from "../LegalReconsentGate";

it("shows the policy inside the gate and comes back from it", () => {
  let tree!: ReactTestRenderer;
  act(() => {
    tree = create(React.createElement(LegalReconsentGate));
  });
  const all = (type: string) => tree.root.findAll((n) => (n.type as unknown) === type);
  const pressableWith = (text: string) =>
    all("Pressable").find((p) =>
      p.findAll((n) => (n.type as unknown) === "Text" && String(n.props.children).includes(text)).length
    )!;

  act(() => pressableWith("settings.termsConditions").props.onPress());

  const body = all("Modal")[0].findAll((n) => (n.type as unknown) === "LegalDocumentBody");
  expect(body.map((b) => b.props.slug)).toEqual(["terms"]);
  expect(navigate).not.toHaveBeenCalled();

  act(() => all("CloseButton")[0].props.onPress());
  expect(all("LegalDocumentBody")).toHaveLength(0);
  expect(all("Switch")).toHaveLength(1);
});
