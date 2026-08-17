/**
 * Auth domain logic + screen contract smoke (runs in CI without a device).
 * Maestro covers navigation/UI: e2e/maestro/auth-*.yaml
 */
import fs from "fs";
import path from "path";
import { AccountType } from "../../../constants/accountType";
import {
  minAgeForAccountType,
  parseDateOfBirth,
  validateSignupDateOfBirth,
  TRAINEE_MIN_AGE,
  TRAINER_MIN_AGE,
} from "../lib/agePolicy";
import {
  isSignupPasswordValid,
  signupPasswordError,
  SIGNUP_PASSWORD_RULES,
} from "../utils/passwordValidation";

const AUTH_ROOT = path.join(__dirname, "..");

function readScreen(rel: string): string {
  return fs.readFileSync(path.join(AUTH_ROOT, rel), "utf8");
}

describe("signup password policy", () => {
  it("requires length, upper, lower, special", () => {
    expect(SIGNUP_PASSWORD_RULES).toHaveLength(4);
    expect(isSignupPasswordValid("short1!")).toBe(false);
    expect(isSignupPasswordValid("longenough1")).toBe(false);
    expect(isSignupPasswordValid("LONGLONG1!")).toBe(false);
    expect(isSignupPasswordValid("longEnough1")).toBe(false);
    expect(isSignupPasswordValid("LongEnough1!")).toBe(true);
  });

  it("returns the first failing rule label", () => {
    expect(signupPasswordError("a")).toBe("At least 8 characters");
    expect(signupPasswordError("longenough")).toMatch(/uppercase|special|lowercase/i);
    expect(signupPasswordError("LongEnough1!")).toBeNull();
  });
});

describe("signup age policy", () => {
  it("sets min ages by account type", () => {
    expect(minAgeForAccountType(AccountType.TRAINEE)).toBe(TRAINEE_MIN_AGE);
    expect(minAgeForAccountType(AccountType.TRAINER)).toBe(TRAINER_MIN_AGE);
    expect(minAgeForAccountType(null)).toBe(TRAINEE_MIN_AGE);
  });

  it("parses YYYY-MM-DD and YYYY-MM and rejects invalid calendar dates", () => {
    expect(parseDateOfBirth("2000-01-15")?.getUTCDate()).toBe(15);
    expect(parseDateOfBirth("2000-06")?.getUTCMonth()).toBe(5);
    expect(parseDateOfBirth("2000-02-30")).toBeNull();
    expect(parseDateOfBirth("01/15/2000")).toBeNull();
  });

  it("validates DOB for enthusiast vs expert", () => {
    const recent = new Date();
    const tooYoungEnthusiast = `${recent.getUTCFullYear() - 5}-01-01`;
    const okEnthusiast = "2010-06-15";
    const tooYoungExpert = "2015-01-01";
    const okExpert = "2005-01";

    expect(validateSignupDateOfBirth("", AccountType.TRAINEE)).toMatch(
      /select birth month and year/i
    );
    expect(validateSignupDateOfBirth(tooYoungEnthusiast, AccountType.TRAINEE)).toMatch(
      /at least/
    );
    expect(validateSignupDateOfBirth(okEnthusiast, AccountType.TRAINEE)).toBeNull();
    expect(validateSignupDateOfBirth(tooYoungExpert, AccountType.TRAINER)).toMatch(/at least/);
    expect(validateSignupDateOfBirth(okExpert, AccountType.TRAINER)).toBeNull();
    expect(validateSignupDateOfBirth("2099-01-01", AccountType.TRAINEE)).toMatch(/future/i);
  });
});

describe("auth screen flows (structural)", () => {
  it("login wires sign-in, forgot password, signup, magic link, social", () => {
    const login = readScreen("screens/LoginScreen.tsx");
    expect(login).toContain('navigate("ForgotPassword")');
    expect(login).toContain('navigate("SignUp")');
    expect(login).toContain('navigate("MagicLinkRequest"');
    expect(login).toContain("signIn(");
    expect(login).toContain("SocialAuthButtons");
    expect(login).toContain("rememberMe");
    expect(login).toContain("wakeUpRequired");
    expect(login).toContain('navigate("WakeUp"');
  });

  it("signup walks accountType → category → profile → verify → password", () => {
    const signup = readScreen("screens/SignUpScreen.tsx");
    expect(signup).toContain('"accountType"');
    expect(signup).toContain('"category"');
    expect(signup).toContain('"profile"');
    expect(signup).toContain('"verify"');
    expect(signup).toContain('"password"');
    expect(signup).toContain("SignupInlineOtp");
    expect(signup).toContain("LegalTermsAcceptance");
    expect(signup).toContain("isSignupPasswordValid");
    expect(signup).toContain("postSignUp");
    expect(signup).toContain("extractLoginTokens");
    expect(signup).toContain("completeSessionFromTokens");
    expect(signup).toContain("signIn(");
  });

  it("forgot password posts email then returns to login", () => {
    const forgot = readScreen("screens/ForgotPasswordScreen.tsx");
    expect(forgot).toContain("postForgotPassword");
    expect(forgot).toContain('navigate("Login")');
    expect(forgot).toContain("auth.sendResetLink");
  });

  it("magic link request then verify screens exist", () => {
    const request = readScreen("screens/MagicLinkRequestScreen.tsx");
    const verify = readScreen("screens/MagicLinkVerifyScreen.tsx");
    expect(request).toContain("postMagicLinkRequest");
    expect(request).toContain('replace("MagicLinkVerify"');
    expect(verify).toContain("auth.magicLink.verifyCta");
  });

  it("auth stack registers all public entry screens", () => {
    const nav = fs.readFileSync(
      path.join(AUTH_ROOT, "..", "..", "navigation", "AuthNavigator.tsx"),
      "utf8"
    );
    for (const name of [
      "Login",
      "SignUp",
      "ForgotPassword",
      "MagicLinkRequest",
      "MagicLinkVerify",
      "WakeUp",
    ]) {
      expect(nav).toContain(`name="${name}"`);
    }
  });
});
