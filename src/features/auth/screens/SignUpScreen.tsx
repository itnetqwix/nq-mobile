import { useQuery } from "@tanstack/react-query";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { useNavigation } from "@react-navigation/native";
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from "react-native";
import { NetqwixLogo } from "../../../components/brand/NetqwixLogo";
import {
  Avatar,
  Button,
  FormField,
  MonthYearDobField,
  PasswordVisibilityToggle,
  ScreenContainer,
  Stack,
} from "../../../components/ui";
import { FadeInView } from "../../../lib/motion/FadeInView";
import { AccountType } from "../../../constants/accountType";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { getApiErrorMessage } from "../../../lib/http/getApiErrorMessage";
import { queryKeys } from "../../../lib/queryKeys";
import { radii, space, typography, useThemeColors, useThemedStyles } from "../../../theme";
import { postSignUp } from "../api/authApi";
import { extractLoginTokens } from "../../../lib/http/parseLoginResponse";
import { postAppleVerify, postGoogleVerify } from "../api/socialAuth";
import { fetchSportCategories } from "../api/masterApi";
import { SignupCategoryPicker } from "../components/SignupCategoryPicker";
import type { SignUpPayload } from "../api/types";
import { PasswordRequirements } from "../components/PasswordRequirements";
import { AuthEscapeLink } from "../components/AuthEscapeLink";
import { AuthModalChrome } from "../components/AuthModalChrome";
import { SignupInlineOtp } from "../components/SignupInlineOtp";
import { checkSignupContact } from "../api/signupOtpApi";
import {
  PhoneCountryInput,
  DEFAULT_PHONE_COUNTRY,
  formatE164Phone,
  isValidNationalPhone,
} from "../components/PhoneCountryInput";
import { splitE164Phone, type PhoneCountry } from "../../../lib/phone/countryDialCodes";
import { LegalTermsAcceptance } from "../components/LegalTermsAcceptance";
import { SocialAuthButtons } from "../components/SocialAuthButtons";
import { useAuth } from "../context/AuthContext";
import { useLoader } from "../../../components/brand/LoaderProvider";
import { promptEnableAppUnlock } from "../security/appUnlock";
import {
  isSignupPasswordValid,
  signupPasswordError,
} from "../utils/passwordValidation";
import type { AuthScreenProps } from "../../../navigation/types";
import { useReferralSignupParams } from "../../referral/hooks/useReferralSignupParams";
import { fetchReferralResolve } from "../../referral/api/referralApi";
import {
  clearSignupDraft,
  loadSignupDraft,
  saveSignupDraft,
} from "../lib/signupDraftStorage";
import { Icon } from "@/components/ui";
import {
  minAgeForAccountType,
  validateSignupDateOfBirth,
} from "../lib/agePolicy";

const EMAIL_RE = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/;

type SignUpStep = "accountType" | "category" | "profile" | "verify" | "password";

const STEP_ORDER: SignUpStep[] = ["accountType", "category", "profile", "verify", "password"];

export function SignUpScreen({ navigation, route }: AuthScreenProps<"SignUp">) {
  const parentNav = useNavigation();
  const { t } = useAppTranslation();
  const c = useThemeColors();
  const styles = useSignUpStyles();
  const { signIn, completeSessionFromTokens } = useAuth();
  const { showLoader, hideLoader } = useLoader();
  const isSsoSignup = Boolean(route.params?.isGoogleRegister || route.params?.ssoProvider);
  const ssoLabel =
    route.params?.ssoProvider === "apple"
      ? t("auth.ssoApple")
      : route.params?.ssoProvider === "google"
        ? t("auth.ssoGoogle")
        : t("auth.ssoGeneric");

  const [step, setStep] = useState<SignUpStep>(isSsoSignup ? "accountType" : "accountType");
  const [fullname, setFullname] = useState(route.params?.prefillName ?? "");
  const [email, setEmail] = useState(route.params?.prefillEmail ?? "");
  const ssoPicture = route.params?.prefillPicture ?? "";
  const [phoneCountry, setPhoneCountry] = useState<PhoneCountry>(DEFAULT_PHONE_COUNTRY);
  const [phoneNational, setPhoneNational] = useState("");
  const mobile = useMemo(
    () => formatE164Phone(phoneCountry.dial, phoneNational),
    [phoneCountry.dial, phoneNational]
  );
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [emailVerified, setEmailVerified] = useState(isSsoSignup);
  const [phoneVerified, setPhoneVerified] = useState(false);
  const [accountType, setAccountType] = useState<string>(AccountType.TRAINEE);
  const [category, setCategory] = useState<string | null>(null);
  const [dateOfBirth, setDateOfBirth] = useState("");
  const [tcpa, setTcpa] = useState(false);
  const acceptedTermsAndPrivacy = true;
  const deepReferral = useReferralSignupParams();
  const referralCodeParam = (
    route.params?.referralCode ?? deepReferral.referralCode
  )
    ?.trim()
    .toUpperCase();
  const referrerIdParam = (route.params?.referrerId ?? deepReferral.referrerId)?.trim();
  const lockedInviteType =
    (route.params?.lockedAccountType as
      | typeof AccountType.TRAINER
      | typeof AccountType.TRAINEE
      | undefined) ??
    deepReferral.lockedAccountType ??
    (deepReferral.asExpert === true ? AccountType.TRAINER : null);
  const suggestedInviteType = lockedInviteType;
  const suggestedInviteTypeRef = useRef(suggestedInviteType);
  suggestedInviteTypeRef.current = suggestedInviteType;
  const [inviteNotice, setInviteNotice] = useState<string | null>(null);

  useEffect(() => {
    if (suggestedInviteType) {
      setAccountType(suggestedInviteType);
      setInviteNotice(t("auth.signupPendingInviteNotice"));
    }
  }, [suggestedInviteType, t]);

  useEffect(() => {
    const trimmed = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      void (async () => {
        try {
          const res = await checkSignupContact("email", { email: trimmed });
          if (cancelled) return;
          if (res.available && res.pendingInvite?.hasInvite) {
            setInviteNotice(
              res.pendingInvite.message?.trim() || t("auth.signupPendingInviteNotice")
            );
          } else if (!suggestedInviteTypeRef.current) {
            setInviteNotice(null);
          }
        } catch {
          /* verify step surfaces contact errors */
        }
      })();
    }, 450);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [email, t]);

  const referralResolveQuery = useQuery({
    queryKey: ["referralResolve", referralCodeParam, referrerIdParam],
    queryFn: async () => {
      if (referralCodeParam) return fetchReferralResolve(referralCodeParam);
      return null;
    },
    enabled: Boolean(referralCodeParam),
    staleTime: 300_000,
  });

  useEffect(() => {
    if (route.params?.prefillEmail && isSsoSignup) {
      setEmail(route.params.prefillEmail);
      setEmailVerified(true);
    }
    if (route.params?.prefillName) {
      setFullname((prev) => prev || route.params?.prefillName || "");
    }
  }, [route.params?.prefillEmail, route.params?.prefillName, isSsoSignup]);

  useEffect(() => {
    if (isSsoSignup) return;
    void loadSignupDraft().then((draft) => {
      if (!draft?.updatedAt) return;
      const ageMs = Date.now() - new Date(draft.updatedAt).getTime();
      if (ageMs > 7 * 24 * 60 * 60 * 1000) {
        void clearSignupDraft();
        return;
      }
      if (draft.step) setStep(draft.step as SignUpStep);
      if (draft.fullname) setFullname(draft.fullname);
      if (draft.email) setEmail(draft.email);
      if (draft.mobile) {
        const split = splitE164Phone(draft.mobile);
        setPhoneCountry(split.country);
        setPhoneNational(split.national);
      }
      // Invite role is a soft pre-select; a draft may still override if no invite hint.
      if (draft.accountType && !suggestedInviteTypeRef.current) {
        setAccountType(draft.accountType);
      }
      if (draft.category !== undefined) setCategory(draft.category);
      if (draft.dateOfBirth) setDateOfBirth(draft.dateOfBirth);
      if (draft.emailVerified) setEmailVerified(true);
      if (draft.phoneVerified) setPhoneVerified(true);
    });
  }, [isSsoSignup]);

  useEffect(() => {
    if (isSsoSignup) return;
    void saveSignupDraft({
      step,
      fullname,
      email,
      mobile,
      accountType,
      category,
      dateOfBirth,
      emailVerified,
      phoneVerified,
    });
  }, [
    step,
    fullname,
    email,
    mobile,
    accountType,
    category,
    dateOfBirth,
    emailVerified,
    phoneVerified,
    isSsoSignup,
  ]);

  const isTrainerAccount = accountType === AccountType.TRAINER;

  const categoriesQuery = useQuery({
    queryKey: queryKeys.master.sportCategories,
    queryFn: fetchSportCategories,
    staleTime: 1000 * 60 * 30,
    enabled: isTrainerAccount,
  });

  const categories = categoriesQuery.data ?? [];
  const [submitting, setSubmitting] = useState(false);

  const visibleSteps = useMemo(() => {
    const base = isSsoSignup ? STEP_ORDER.filter((s) => s !== "password") : STEP_ORDER;
    return isTrainerAccount ? base : base.filter((s) => s !== "category");
  }, [isSsoSignup, isTrainerAccount]);

  const goBack = () => {
    const idx = visibleSteps.indexOf(step);
    if (idx > 0) setStep(visibleSteps[idx - 1]);
    else navigation.navigate("Login");
  };

  const signInAfterSignup = async (payload: SignUpPayload, loginPassword: string) => {
    const data = await postSignUp(payload);
    const tokens = extractLoginTokens(data);
    if (tokens) {
      await completeSessionFromTokens(tokens);
      return;
    }
    await signIn(payload.email.trim().toLowerCase(), loginPassword);
  };

  const signInAfterSsoSignup = async (payload: SignUpPayload) => {
    const data = await postSignUp(payload);
    const tokens = extractLoginTokens(data);
    if (tokens) {
      await completeSessionFromTokens(tokens);
      return;
    }
    const emailNorm = payload.email.trim().toLowerCase();
    if (route.params?.googleIdToken) {
      const result = await postGoogleVerify({
        email: emailNorm,
        id_token: route.params.googleIdToken,
      });
      if (result.kind !== "tokens") {
        throw new Error(t("auth.signUpSsoLoginFailed"));
      }
      await completeSessionFromTokens(result);
    } else if (route.params?.appleIdentityToken) {
      const result = await postAppleVerify({
        email: emailNorm,
        identity_token: route.params.appleIdentityToken,
      });
      if (result.kind !== "tokens") {
        throw new Error(t("auth.signUpSsoLoginFailed"));
      }
      await completeSessionFromTokens(result);
    } else {
      throw new Error(t("auth.signUpSsoLoginFailed"));
    }
  };

  const runSignup = async (
    payload: SignUpPayload,
    mode: "password" | "sso",
    loginPassword?: string
  ) => {
    setSubmitting(true);
    showLoader(t("auth.creatingAccount"));
    try {
      if (mode === "sso") {
        await signInAfterSsoSignup(payload);
      } else if (loginPassword) {
        await signInAfterSignup(payload, loginPassword);
      }
      await clearSignupDraft();
    } catch (err) {
      Alert.alert(t("auth.signUpFailed"), getApiErrorMessage(err));
      return;
    } finally {
      // Always dismiss the loader before yielding so the dashboard is
      // immediately interactive — promptEnableAppUnlock runs after.
      hideLoader();
      setSubmitting(false);
    }
    // Non-blocking: runs after the loader is gone and navigation is settled.
    void promptEnableAppUnlock().catch(() => {});
  };

  const profileError = (): string | null => {
    if (!fullname.trim() || !/^[A-Za-z\s]+$/.test(fullname.trim())) {
      return t("auth.fullNameInvalid");
    }
    if (!EMAIL_RE.test(email.trim())) return t("auth.emailInvalidShort");
    if (!isValidNationalPhone(phoneCountry, phoneNational)) {
      return t("auth.phoneInvalid");
    }
    const ageErr = validateSignupDateOfBirth(dateOfBirth, accountType);
    if (ageErr) {
      return t("auth.agePolicyError", { defaultValue: ageErr });
    }
    return null;
  };

  const verifyError = (): string | null => {
    if (!isSsoSignup && !emailVerified) return t("auth.verifyEmailOtp");
    if (!tcpa) return t("auth.tcpaRequired");
    return null;
  };

  const categoryError = (): string | null => {
    if (!isTrainerAccount) return null;
    if (!category) return t("auth.chooseCategory");
    return null;
  };

  const passwordErrorMsg = (): string | null => {
    const err = signupPasswordError(password);
    if (err) return t("auth.passwordMustInclude", { detail: err.toLowerCase() });
    if (password !== confirmPassword) return t("auth.passwordsMismatch");
    if (!tcpa) return t("auth.tcpaRequired");
    return null;
  };

  const buildPayload = (usePassword: string, sso?: boolean): SignUpPayload => {
    const seat = accountType;
    return {
      fullname: fullname.trim(),
      email: email.trim(),
      password: usePassword,
      mobile_no: mobile,
      account_type: seat,
      date_of_birth: dateOfBirth.trim(),
      category: seat === AccountType.TRAINER ? (category ?? undefined) : undefined,
      tcpa,
      accepted_terms_and_privacy: acceptedTermsAndPrivacy,
      isGoogleRegister: Boolean(sso && route.params?.ssoProvider === "google"),
      isAppleRegister: Boolean(sso && route.params?.ssoProvider === "apple"),
      sso_signup_token: sso ? route.params?.ssoSignupToken : undefined,
      ...(referralCodeParam ? { referral_code: referralCodeParam } : {}),
      ...(referrerIdParam ? { referrer_id: referrerIdParam } : {}),
    };
  };

  const onContinueFromAccountType = () => {
    setStep(isTrainerAccount ? "category" : "profile");
  };

  const onContinueFromCategory = () => {
    const err = categoryError();
    if (err) {
      Alert.alert(t("auth.checkFormTitle"), err);
      return;
    }
    setStep("profile");
  };

  const onContinueFromProfile = () => {
    const err = profileError();
    if (err) {
      Alert.alert(t("auth.checkFormTitle"), err);
      return;
    }
    setStep("verify");
  };

  const onContinueFromVerify = () => {
    const err = verifyError();
    if (err) {
      Alert.alert(t("auth.checkFormTitle"), err);
      return;
    }
    if (isSsoSignup) {
      void runSignup(buildPayload("*****", true), "sso");
      return;
    }
    setStep("password");
  };

  const onSubmit = () => {
    const err = passwordErrorMsg();
    if (err) {
      Alert.alert(t("auth.checkPasswordTitle"), err);
      return;
    }
    void runSignup(buildPayload(password, false), "password", password);
  };

  const onSocialTokens = async (tokens: { access_token: string; account_type: string }) => {
    showLoader(t("auth.signingIn"));
    try {
      await completeSessionFromTokens(tokens);
      await promptEnableAppUnlock();
      const parent = parentNav.getParent();
      if (parent?.canGoBack()) {
        parent.goBack();
      }
    } finally {
      hideLoader();
    }
  };

  return (
    <AuthModalChrome>
      <ScreenContainer
        scroll
        dismissKeyboardOnTap
        applyTopInset={false}
        applyBottomInset={false}
        padding="lg"
        background={c.background}
        contentStyle={styles.scrollContent}
      >
        <FadeInView index={0} style={styles.brand}>
          <NetqwixLogo maxWidth={220} />
        </FadeInView>
        <FadeInView index={1}>
          <Text style={[typography.titleLg, { color: c.text, marginTop: space.sm }]}>
            {t("auth.createAccount")}
          </Text>
        </FadeInView>
        {referralResolveQuery.data?.referrerName ? (
          <FadeInView index={2} style={styles.referralBanner}>
            <Text style={styles.referralBannerText}>
              {t("auth.referredBy", {
                defaultValue: "Referred by {{name}}",
                name: referralResolveQuery.data.referrerName,
              })}
            </Text>
          </FadeInView>
        ) : null}
        <FadeInView index={3} style={styles.stepRow}>
          {visibleSteps.map((s, i) => (
            <React.Fragment key={s}>
              {i > 0 ? (
                <Icon name="chevron-forward" size={10} color={c.textMuted} />
              ) : null}
              <StepPill
                label={stepLabel(t, s, isSsoSignup)}
                active={step === s}
                done={visibleSteps.indexOf(step) > i}
              />
            </React.Fragment>
          ))}
        </FadeInView>

        {step !== "accountType" ? (
          <Pressable onPress={goBack} style={styles.backLink}>
            <Icon name="arrow-back" size={18} color={c.brandAccent} />
            <Text style={styles.link}>{t("common.back")}</Text>
          </Pressable>
        ) : (
          <AuthEscapeLink
            variant="signin"
            onNavigateToLogin={() => navigation.navigate("Login")}
          />
        )}

        {step === "accountType" ? (
          <Stack gap="md">
            {!isSsoSignup ? (
              <SocialAuthButtons
                navigation={navigation as never}
                onTokens={onSocialTokens}
                mode="signup"
              />
            ) : null}
            <Text style={styles.sectionLabel}>{t("auth.accountTypeLabel")}</Text>
            <Text style={styles.categoryHint}>
              {inviteNotice || t("auth.accountTypeStepHint")}
            </Text>
            <View style={styles.row}>
              <TypeChip
                label={t("auth.trainee")}
                selected={accountType === AccountType.TRAINEE}
                onPress={() => {
                  setAccountType(AccountType.TRAINEE);
                  setCategory(null);
                }}
              />
              <TypeChip
                label={t("auth.trainer")}
                selected={accountType === AccountType.TRAINER}
                onPress={() => {
                  setAccountType(AccountType.TRAINER);
                }}
              />
            </View>
            <Button
              label={t("auth.continue")}
              size="lg"
              onPress={onContinueFromAccountType}
              disabled={!accountType}
            />
          </Stack>
        ) : null}

        {step === "category" && isTrainerAccount ? (
          <Stack gap="md">
            <Text style={styles.sectionLabel}>{t("auth.categoryTrainerTitle")}</Text>
            <Text style={styles.categoryHint}>{t("auth.categoryStepHint")}</Text>
            <ScrollView
              style={styles.categoryPickerScroll}
              contentContainerStyle={styles.categoryPickerContent}
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
            >
              <SignupCategoryPicker
                categories={categories}
                selected={category}
                onSelect={setCategory}
                loading={categoriesQuery.isLoading}
              />
            </ScrollView>
            <Button
              label={t("auth.continue")}
              size="lg"
              onPress={onContinueFromCategory}
              disabled={!category}
            />
          </Stack>
        ) : null}

        {step === "profile" ? (
          <Stack gap="md">
            {isSsoSignup ? (
              <View style={styles.ssoAvatarRow}>
                <Avatar uri={ssoPicture || undefined} name={fullname || email} size="lg" />
                <Text style={styles.ssoAvatarHint}>
                  {ssoPicture
                    ? t("auth.ssoPhotoHint", {
                        defaultValue:
                          "Using your {{provider}} photo as your profile picture. You can change it later in Settings.",
                        provider: ssoLabel,
                      })
                    : t("auth.ssoNoPhotoHint", {
                        defaultValue:
                          "Signed in with {{provider}}. Add a photo later in Settings.",
                        provider: ssoLabel,
                      })}
                </Text>
              </View>
            ) : null}
            <FormField
              label={t("auth.fullName")}
              value={fullname}
              onChangeText={setFullname}
              autoCapitalize="words"
              required
            />
            <FormField
              label={t("auth.email")}
              value={email}
              onChangeText={(text) => {
                setEmail(text);
                setEmailVerified(false);
              }}
              autoCapitalize="none"
              keyboardType="email-address"
              editable={!isSsoSignup}
              required
            />
            {isSsoSignup && emailVerified ? (
              <View style={styles.ssoVerified}>
                <Icon name="checkmark-circle" size={18} color={c.success} />
                <Text style={styles.ssoVerifiedText}>
                  {t("auth.emailVerifiedWith", { provider: ssoLabel })}
                </Text>
              </View>
            ) : null}
            <PhoneCountryInput
              label={t("auth.phone")}
              country={phoneCountry}
              nationalNumber={phoneNational}
              onChangeCountry={(next) => {
                setPhoneCountry(next);
                setPhoneVerified(false);
              }}
              onChangeNational={(text) => {
                setPhoneNational(text);
                setPhoneVerified(false);
              }}
              required
            />
            <MonthYearDobField
              label={t("auth.dateOfBirth", { defaultValue: "Date of birth" })}
              value={dateOfBirth}
              onChange={setDateOfBirth}
              required
            />
            <Text style={styles.categoryHint}>
              {t("auth.agePolicyHint", {
                defaultValue: "Month and year only. You must be at least {{minAge}} years old for this account type.",
                minAge: minAgeForAccountType(accountType),
              })}
            </Text>
            <Button
              label={t("auth.continue")}
              size="lg"
              onPress={onContinueFromProfile}
              disabled={Boolean(profileError())}
            />
          </Stack>
        ) : null}

        {step === "verify" ? (
          <Stack gap="md">
            <Text style={styles.categoryHint}>
              {isSsoSignup
                ? t("auth.verifyStepHintSso", {
                    defaultValue:
                      "Your email is already verified with Google or Apple. Accept the terms below to finish.",
                  })
                : t("auth.verifyStepHintEmailOnly", {
                    defaultValue:
                      "Verify your email to continue. SMS code is not required right now.",
                  })}
            </Text>
            {!isSsoSignup ? (
              <SignupInlineOtp
                channel="email"
                email={email}
                verified={emailVerified}
                onVerified={() => setEmailVerified(true)}
                onPendingInvite={(invite) => {
                  if (invite?.hasInvite) {
                    setInviteNotice(
                      invite.message?.trim() || t("auth.signupPendingInviteNotice")
                    );
                    return;
                  }
                  if (!suggestedInviteType) setInviteNotice(null);
                }}
              />
            ) : (
              <View style={styles.ssoVerified}>
                <Icon name="checkmark-circle" size={18} color={c.success} />
                <Text style={styles.ssoVerifiedText}>
                  {t("auth.emailVerifiedWith", { provider: ssoLabel })}
                </Text>
              </View>
            )}
            {/* T&C required on verify step for ALL signup paths */}
            <LegalTermsAcceptance
              onOpenLegal={(slug) => navigation.navigate("LegalDocument", { slug })}
            />
            <View style={styles.tcpaRow}>
              <Switch value={tcpa} onValueChange={setTcpa} />
              <Text style={styles.tcpaText}>
                {t("auth.tcpaConsent")}
                <Text style={{ color: c.danger }}> *</Text>
              </Text>
            </View>
            <Button
              label={isSsoSignup ? t("auth.createAccount") : t("auth.continue")}
              size="lg"
              loading={submitting && isSsoSignup}
              onPress={onContinueFromVerify}
              disabled={Boolean(verifyError())}
            />
          </Stack>
        ) : null}

        {step === "password" ? (
          <Stack gap="md">
            <PasswordRequirements password={password} />
            <FormField
              label={t("auth.password")}
              value={password}
              onChangeText={setPassword}
              secureTextEntry={!showPassword}
              autoCapitalize="none"
              autoCorrect={false}
              required
              trailing={
                <PasswordVisibilityToggle
                  visible={showPassword}
                  onToggle={() => setShowPassword((v) => !v)}
                />
              }
            />
            <FormField
              label={t("auth.confirmPassword")}
              value={confirmPassword}
              onChangeText={setConfirmPassword}
              secureTextEntry={!showConfirm}
              autoCapitalize="none"
              autoCorrect={false}
              required
              trailing={
                <PasswordVisibilityToggle
                  visible={showConfirm}
                  onToggle={() => setShowConfirm((v) => !v)}
                />
              }
            />
            <LegalTermsAcceptance
              onOpenLegal={(slug) => navigation.navigate("LegalDocument", { slug })}
            />
            <View style={styles.tcpaRow}>
              <Switch value={tcpa} onValueChange={setTcpa} />
              <Text style={styles.tcpaText}>
                {t("auth.tcpaConsent")}
                <Text style={{ color: c.danger }}> *</Text>
              </Text>
            </View>
            <Button
              label={t("auth.createAccount")}
              loading={submitting}
              onPress={onSubmit}
              size="lg"
              disabled={
                !isSignupPasswordValid(password) ||
                password !== confirmPassword ||
                !tcpa
              }
            />
          </Stack>
        ) : null}

        {step === "accountType" ? (
          <Pressable onPress={() => navigation.navigate("Login")} style={styles.back}>
            <Text style={styles.link}>{t("auth.alreadyHaveAccountSignIn")}</Text>
          </Pressable>
        ) : null}
      </ScreenContainer>
    </AuthModalChrome>
  );
}

function stepLabel(
  t: (key: string) => string,
  step: SignUpStep,
  isSso: boolean
): string {
  switch (step) {
    case "accountType":
      return t("auth.stepAccountType");
    case "category":
      return t("auth.stepCategory");
    case "profile":
      return t("auth.stepProfile");
    case "verify":
      return t("auth.stepVerify");
    case "password":
      return isSso ? t("auth.stepFinish") : t("auth.stepPassword");
    default:
      return step;
  }
}

function StepPill({
  label,
  active,
  done,
}: {
  label: string;
  active: boolean;
  done: boolean;
}) {
  const styles = useSignUpStyles();
  return (
    <View
      style={[
        styles.pill,
        active && styles.pillActive,
        done && !active && styles.pillDone,
      ]}
    >
      <Text
        style={[styles.pillText, (active || done) && styles.pillTextActive]}
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.85}
      >
        {label}
      </Text>
    </View>
  );
}

function TypeChip({
  label,
  selected,
  onPress,
  disabled = false,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
  disabled?: boolean;
}) {
  const styles = useSignUpStyles();
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={[
        styles.chip,
        selected && styles.chipSelected,
        disabled && !selected && styles.chipDisabled,
      ]}
    >
      <Text style={[styles.chipText, selected && styles.chipTextSelected]}>{label}</Text>
    </Pressable>
  );
}

function useSignUpStyles() {
  return useThemedStyles((palette) =>
    StyleSheet.create({
      scrollContent: { flexGrow: 1 },
      referralBanner: {
        marginTop: space.sm,
        padding: space.sm,
        borderRadius: radii.md,
        backgroundColor: palette.brandAccentSubtle,
        borderWidth: 1,
        borderColor: palette.brandAccent,
      },
      referralBannerText: {
        ...typography.bodySm,
        color: palette.brandNavy,
        fontWeight: "600",
      },
      brand: { alignItems: "center", marginTop: space.xs },
      stepRow: {
        flexDirection: "row",
        alignItems: "center",
        flexWrap: "nowrap",
        gap: 2,
        marginVertical: space.sm,
      },
      pill: {
        flexShrink: 1,
        minWidth: 0,
        paddingHorizontal: 6,
        paddingVertical: 5,
        borderRadius: radii.pill,
        backgroundColor: palette.surfaceElevated,
        borderWidth: 1,
        borderColor: palette.border,
      },
      pillActive: {
        backgroundColor: palette.brandAccentSubtle,
        borderColor: palette.brandAccent,
      },
      pillDone: { borderColor: palette.success },
      pillText: { fontSize: 10, fontWeight: "600", color: palette.textMuted },
      pillTextActive: { color: palette.brandNavy },
      sectionLabel: {
        fontSize: 14,
        fontWeight: "600",
        marginBottom: space.sm,
        color: palette.text,
      },
      row: {
        flexDirection: "row",
        gap: space.sm,
        marginBottom: space.md,
        flexWrap: "wrap",
      },
      categoryHint: {
        fontSize: 13,
        color: palette.textMuted,
        lineHeight: 18,
        marginBottom: space.sm,
      },
      categoryPickerScroll: {
        maxHeight: 340,
        marginBottom: space.sm,
      },
      categoryPickerContent: {
        paddingBottom: space.sm,
      },
      chip: {
        flex: 1,
        minWidth: 120,
        paddingVertical: 14,
        paddingHorizontal: 14,
        borderRadius: radii.md,
        borderWidth: 1,
        borderColor: palette.border,
        backgroundColor: palette.surfaceElevated,
        alignItems: "center",
      },
      chipSelected: {
        borderColor: palette.brandAccent,
        backgroundColor: palette.brandAccentSubtle,
      },
      chipDisabled: {
        opacity: 0.4,
      },
      chipText: { color: palette.text, fontWeight: "600" },
      chipTextSelected: { color: palette.brandAccent },
      tcpaRow: {
        flexDirection: "row",
        alignItems: "flex-start",
        gap: space.sm,
        marginVertical: space.md,
      },
      tcpaText: {
        flex: 1,
        fontSize: 13,
        color: palette.textMuted,
        lineHeight: 18,
      },
      backLink: {
        flexDirection: "row",
        alignItems: "center",
        gap: 6,
        marginBottom: space.sm,
      },
      back: { marginTop: space.lg, alignItems: "center" },
      link: { color: palette.brandAccent, fontWeight: "600" },
      ssoVerified: {
        flexDirection: "row",
        alignItems: "center",
        gap: space.sm,
        marginBottom: space.sm,
      },
      ssoVerifiedText: { color: palette.success, fontWeight: "600", fontSize: 14 },
      ssoAvatarRow: {
        flexDirection: "row",
        alignItems: "center",
        gap: space.sm,
        marginBottom: space.xs,
      },
      ssoAvatarHint: {
        flex: 1,
        fontSize: 13,
        color: palette.textMuted,
        lineHeight: 18,
      },
    })
  );
}
