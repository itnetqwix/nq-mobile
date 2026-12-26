/**
 * Pending and rejected experts (grace period included) stay blocked from booking and going
 * online. The app must say so, not promise full use or a review that is not happening.
 */
import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";

let gate: { softGate: boolean; status: Record<string, unknown> | null; reviewStatus?: string | null };

jest.mock("react-native", () => require("../../auth/__tests__/support/rn").reactNative());
jest.mock("@/i18n/useAppTranslation", () => require("../../auth/__tests__/support/rn").i18n(), {
  virtual: true,
});
jest.mock("@/components/ui", () => require("../../auth/__tests__/support/rn").uiKit(), { virtual: true });
jest.mock("../../../theme", () => require("../../auth/__tests__/support/rn").theme());
jest.mock("../../../lib/intl/useRoleLabels", () => ({ useRoleLabels: () => ({ expert: "Expert" }) }));
jest.mock("../softGate/TrainerSoftGateContext", () => ({ useTrainerSoftGate: () => gate }));

import { GracePeriodBanner } from "../components/GracePeriodBanner";
import { onVerificationStartRequested } from "../verificationStartEvents";
import { verificationStartRoute } from "../verificationStartRoute";

function render() {
  let tree!: ReactTestRenderer;
  act(() => {
    tree = create(React.createElement(GracePeriodBanner));
  });
  const texts = () =>
    tree.root
      .findAll((n) => (n.type as unknown) === "Text")
      .map((n) => String(n.props.children));
  return { tree, texts };
}

const grace = { in_grace_period: true, grace_days_remaining: 30 };

describe("expert verification notice", () => {
  it("tells a pending expert that booking stays off, and starts verification", () => {
    gate = { softGate: true, status: { ...grace, status: "pending" } };
    const started = jest.fn();
    const off = onVerificationStartRequested(started);
    const { tree, texts } = render();
    expect(texts()).toContain("verification.gracePeriodBlockedBody");
    expect(texts()).not.toContain("verification.gracePeriodBody");
    const cta = tree.root.findAll((n) => (n.type as unknown) === "Pressable")[0];
    expect(cta.props.accessibilityRole).toBe("button");
    act(() => cta.props.onPress());
    expect(started).toHaveBeenCalledTimes(1);
    off();
  });

  it("keeps the old wording for an expert who is not held back", () => {
    gate = { softGate: false, status: { ...grace, status: "approved" } };
    expect(render().texts()).toContain("verification.gracePeriodBody");
  });

  it.each([
    ["rejected", { ...grace, status: "rejected" }],
    ["already submitted", { ...grace, status: "pending", submitted_for_review_at: "2026-12-01" }],
    ["outside the grace period", { status: "pending", in_grace_period: false }],
  ])("shows nothing when %s", (_name, status) => {
    gate = { softGate: true, status };
    expect(render().texts()).toEqual([]);
  });
});

describe("where 'Start verification' lands", () => {
  it("starts at contact or profile for a grace-period expert, whatever step the server reports", () => {
    const base = { ...grace, step: "completed" };
    expect(verificationStartRoute({ ...base, contact_substep: "email" })).toBe("Contact");
    expect(verificationStartRoute({ ...base, contact_substep: "complete" })).toBe("Profile");
  });

  it("leaves the normal routing alone", () => {
    expect(verificationStartRoute({ step: "account_created", contact_substep: "email" })).toBe("Contact");
    expect(verificationStartRoute({ step: "under_review", contact_substep: "complete" })).toBe("Pending");
    expect(verificationStartRoute({ step: "profile_face_complete", contact_substep: "complete" })).toBe("Profile");
  });
});
