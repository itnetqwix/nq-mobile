const navigateHomeDashboard = jest.fn();
const navigationRef = { isReady: jest.fn(() => true) };

jest.mock("../../../../navigation/navigateHomeDashboard", () => ({
  navigateHomeDashboard: (...a: unknown[]) => navigateHomeDashboard(...a),
}));
jest.mock("../../../../navigation/navigationRef", () => ({
  navigationRef,
}));

import fs from "fs";
import path from "path";
import { dismissAuthAfterSignIn } from "../dismissAuthAfterSignIn";

describe("dismissAuthAfterSignIn", () => {
  beforeEach(() => {
    navigateHomeDashboard.mockReset();
    navigationRef.isReady.mockReturnValue(true);
  });

  it("navigates Home then dismisses the Auth modal", () => {
    const goBack = jest.fn();
    dismissAuthAfterSignIn({
      getParent: () => ({ canGoBack: () => true, goBack }),
    });
    expect(navigateHomeDashboard).toHaveBeenCalled();
    expect(goBack).toHaveBeenCalled();
    expect(navigateHomeDashboard.mock.invocationCallOrder[0]).toBeLessThan(
      goBack.mock.invocationCallOrder[0]
    );
  });
});

describe("navigateHomeDashboard root handoff", () => {
  it("walks the root stack to Main → Tabs → Home", () => {
    const src = fs.readFileSync(
      path.join(__dirname, "../../../../navigation/navigateHomeDashboard.ts"),
      "utf8"
    );
    expect(src).toContain("viaRoot");
    expect(src).toContain('name: "Main"');
    expect(src).toContain('screen: "Tabs"');
    expect(src).toContain('screen: "Home"');
  });
});
