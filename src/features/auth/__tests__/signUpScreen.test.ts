/**
 * F5 (validation messages reachable, real names accepted), F8 (stale email verification).
 */
import React from "react";
import TestRenderer, { act } from "react-test-renderer";
import AsyncStorage from "@react-native-async-storage/async-storage";

jest.mock("react-native", () => require("./support/rn").reactNative());
jest.mock("../../../theme", () => require("./support/rn").theme());
jest.mock("../../../lib/http/getApiErrorMessage", () => ({
  getApiErrorMessage: (e: Error) => e.message,
}));
jest.mock("@/i18n/useAppTranslation", () => require("./support/rn").i18n(), { virtual: true });
jest.mock("@/components/ui", () => require("./support/rn").uiKit(), { virtual: true });
jest.mock("../../../components/ui", () => require("./support/rn").uiKit());
jest.mock("@tanstack/react-query", () => ({
  useQuery: () => ({ data: undefined, isFetching: false, isLoading: false }),
}));
jest.mock("../../../components/brand/NetqwixLogo", () => ({ NetqwixLogo: () => null }));
jest.mock("../../../components/brand/LoaderProvider", () => ({
  useLoader: () => ({ showLoader: jest.fn(), hideLoader: jest.fn() }),
}));
jest.mock("../../../lib/motion/FadeInView", () => ({
  FadeInView: require("./support/rn").host("FadeInView"),
}));
const mockPostSignUp = jest.fn();
jest.mock("../api/authApi", () => ({ postSignUp: (...a: unknown[]) => mockPostSignUp(...a) }));
jest.mock("../api/socialAuth", () => ({}));
jest.mock("../api/masterApi", () => ({}));
const mockCheckContact = jest.fn();
jest.mock("../api/signupOtpApi", () => ({
  checkSignupContact: (...a: unknown[]) => mockCheckContact(...a),
}));
jest.mock("../components/SignupCategoryPicker", () => ({ SignupCategoryPicker: () => null }));
jest.mock("../components/PasswordRequirements", () => ({ PasswordRequirements: () => null }));
jest.mock("../components/AuthEscapeLink", () => ({ AuthEscapeLink: () => null }));
jest.mock("../components/AuthModalChrome", () => ({
  AuthModalChrome: require("./support/rn").host("AuthModalChrome"),
}));
jest.mock("../components/SignupInlineOtp", () => ({
  SignupInlineOtp: require("./support/rn").host("SignupInlineOtp"),
}));
jest.mock("../components/SignupExpertProfileStep", () => ({
  emptyExpertProfileDraft: { photoUri: null, about: "", hourlyRate: "" },
  SignupExpertProfileStep: () => null,
}));
jest.mock("../components/SignupExpertAvailabilityStep", () => ({
  emptyExpertAvailabilityDraft: {},
  countDraftSlots: () => 0,
  draftToAvailableSlots: () => [],
  SignupExpertAvailabilityStep: () => null,
}));
jest.mock("../components/PhoneCountryInput", () => ({
  PhoneCountryInput: () => null,
  DEFAULT_PHONE_COUNTRY: { dial: "+1" },
  formatE164Phone: () => "",
  isValidNationalPhone: () => true,
}));
jest.mock("../components/LegalTermsAcceptance", () => ({ LegalTermsAcceptance: () => null }));
jest.mock("../components/SocialAuthButtons", () => ({ SocialAuthButtons: () => null }));
jest.mock("../context/AuthContext", () => ({
  useAuth: () => ({ signIn: jest.fn(), completeSessionFromTokens: jest.fn() }),
}));
jest.mock("../lib/uploadSignupProfilePhoto", () => ({ uploadSignupProfilePhoto: jest.fn() }));
jest.mock("../lib/expertApplicationSubmittedFlag", () => ({}));
jest.mock("../security/appUnlock", () => ({ promptEnableAppUnlock: jest.fn(async () => {}) }));
jest.mock("../../home/api/homeApi", () => ({ postTrainerSlots: jest.fn() }));
jest.mock("../../referral/hooks/useReferralSignupParams", () => ({
  useReferralSignupParams: () => ({}),
}));
jest.mock("../../referral/api/referralApi", () => ({}));
jest.mock("../../referral/api/affiliateApi", () => ({}));
jest.mock("../../referral/lib/referralTouchStore", () => ({
  loadReferralTouch: jest.fn(async () => null),
  clearReferralTouch: jest.fn(),
}));
jest.mock("../screens/signUpStyles", () => ({ useSignUpStyles: () => ({}) }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

import { Alert } from "react-native";
import { SignUpScreen } from "../screens/SignUpScreen";

const DRAFT_KEY = "nq:signup-draft:v1";
const alert = Alert.alert as unknown as jest.Mock;

async function renderWithDraft(draft: Record<string, unknown>) {
  await AsyncStorage.setItem(
    DRAFT_KEY,
    JSON.stringify({ updatedAt: new Date().toISOString(), ...draft })
  );
  let tree!: TestRenderer.ReactTestRenderer;
  await act(async () => {
    tree = TestRenderer.create(
      React.createElement(SignUpScreen as never, {
        navigation: { navigate: jest.fn() },
        route: {},
      })
    );
  });
  // Lets the draft load and the debounced contact check finish.
  await act(async () => {
    await jest.advanceTimersByTimeAsync(600);
  });
  return tree;
}

const button = (tree: TestRenderer.ReactTestRenderer, label: string) =>
  tree.root.find((n) => (n.type as unknown) === "Button" && n.props.label === label);
const all = (tree: TestRenderer.ReactTestRenderer, type: string) =>
  tree.root.findAll((n) => (n.type as unknown) === type);

const profile = {
  step: "profile",
  fullname: "Sam Lee",
  email: "sam@example.com",
  dateOfBirth: "2000-01",
  accountType: "Trainee",
};

beforeAll(() => jest.useFakeTimers());
afterAll(() => jest.useRealTimers());
beforeEach(async () => {
  alert.mockClear();
  mockPostSignUp.mockReset();
  mockCheckContact.mockReset().mockResolvedValue({ available: true });
  await AsyncStorage.clear();
});

describe("profile step", () => {
  it("Continue can be pressed on an incomplete form and says what is wrong", async () => {
    const tree = await renderWithDraft({ ...profile, fullname: "" });
    const next = button(tree, "auth.continue");
    expect(next.props.disabled).toBeFalsy();
    await act(async () => next.props.onPress());
    expect(alert).toHaveBeenCalledWith("auth.checkFormTitle", "auth.fullNameInvalid");
  });

  it.each(["Mary-Jane O'Neil", "José Álvarez", "D’Angelo St. John", "Мария Иванова", "王 伟"])(
    "accepts the name %s",
    async (fullname) => {
      const tree = await renderWithDraft({ ...profile, fullname });
      await act(async () => button(tree, "auth.continue").props.onPress());
      expect(alert).not.toHaveBeenCalled();
      expect(all(tree, "SignupInlineOtp")).toHaveLength(1);
    }
  );

  it.each(["John3", "a@b.com", "---"])("still rejects %s", async (fullname) => {
    const tree = await renderWithDraft({ ...profile, fullname });
    await act(async () => button(tree, "auth.continue").props.onPress());
    expect(alert).toHaveBeenCalledWith("auth.checkFormTitle", "auth.fullNameInvalid");
  });

  it("does not advance, or claim the email is taken, when the availability check fails", async () => {
    mockCheckContact.mockRejectedValue(new Error("Too many requests"));
    const tree = await renderWithDraft(profile);
    await act(async () => button(tree, "auth.continue").props.onPress());
    expect(alert).toHaveBeenCalledWith("auth.checkFormTitle", "Too many requests");
    expect(JSON.stringify(tree.toJSON())).not.toContain("auth.emailAlreadyRegistered");
    expect(all(tree, "SignupInlineOtp")).toHaveLength(0);
  });
});

describe("step changes", () => {
  it("shows the new step from the top, not at the old scroll position", async () => {
    const tree = await renderWithDraft(profile);
    const { scrollRef } = all(tree, "ScreenContainer")[0]!.props;
    const scrollTo = jest.fn();
    if (scrollRef) scrollRef.current = { scrollTo };
    await act(async () => button(tree, "auth.continue").props.onPress());
    expect(all(tree, "SignupInlineOtp")).toHaveLength(1);
    expect(scrollTo).toHaveBeenCalledWith({ y: 0, animated: false });
  });
});

describe("email verification age", () => {
  const atPassword = { ...profile, step: "password", emailVerified: true };
  const minutesAgo = (m: number) => new Date(Date.now() - m * 60_000).toISOString();

  it("keeps a recent verification", async () => {
    const tree = await renderWithDraft({ ...atPassword, emailVerifiedAt: minutesAgo(5) });
    expect(button(tree, "auth.createAccount")).toBeTruthy();
  });

  it("asks again once the server would no longer accept it", async () => {
    const tree = await renderWithDraft({ ...atPassword, emailVerifiedAt: minutesAgo(40) });
    const otp = all(tree, "SignupInlineOtp")[0];
    expect(otp?.props.verified).toBe(false);
  });

  it("returns to the code step when the server says the verification lapsed", async () => {
    mockPostSignUp.mockRejectedValue(
      new Error("Verify your email with the code we sent before creating an account.")
    );
    const tree = await renderWithDraft({ ...atPassword, emailVerifiedAt: minutesAgo(5) });
    const fields = all(tree, "FormField");
    await act(async () => {
      fields.find((f) => f.props.label === "auth.password")!.props.onChangeText("LongEnough1!");
      fields
        .find((f) => f.props.label === "auth.confirmPassword")!
        .props.onChangeText("LongEnough1!");
      all(tree, "Switch").forEach((s) => s.props.onValueChange(true));
    });
    await act(async () => button(tree, "auth.createAccount").props.onPress());
    expect(all(tree, "SignupInlineOtp")[0]?.props.verified).toBe(false);
  });
});
