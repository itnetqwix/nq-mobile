import { useQuery } from "@tanstack/react-query";
import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Alert,
  Pressable,
  ScrollView,
  Switch,
  Text,
  TextInput,
  View,
  type ScrollViewInstance,
  type TextInputInstance,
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
  UsageBar,
} from "../../../components/ui";
import { FadeInView } from "../../../lib/motion/FadeInView";
import { AccountType } from "../../../constants/accountType";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { getApiErrorMessage } from "../../../lib/http/getApiErrorMessage";
import { queryKeys } from "../../../lib/queryKeys";
import { space, typography, useThemeColors } from "../../../theme";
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
  emptyExpertProfileDraft,
  SignupExpertProfileStep,
  type ExpertProfileDraft,
} from "../components/SignupExpertProfileStep";
import {
  countDraftSlots,
  draftToAvailableSlots,
  emptyExpertAvailabilityDraft,
  SignupExpertAvailabilityStep,
  type ExpertAvailabilityDraft,
} from "../components/SignupExpertAvailabilityStep";
import { uploadSignupProfilePhoto } from "../lib/uploadSignupProfilePhoto";
import { postTrainerSlots } from "../../home/api/homeApi";
import { markExpertApplicationJustSubmitted } from "../lib/expertApplicationSubmittedFlag";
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
import { signupPasswordError } from "../utils/passwordValidation";
import type { AuthScreenProps } from "../../../navigation/types";
import { useReferralSignupParams } from "../../referral/hooks/useReferralSignupParams";
import { fetchReferralResolve } from "../../referral/api/referralApi";
import { fetchAffiliateResolve } from "../../referral/api/affiliateApi";
import { normalizePartnerCode } from "../../referral/lib/affiliateLink";
import {
  clearReferralTouch,
  loadReferralTouch,
  type ReferralTouch,
} from "../../referral/lib/referralTouchStore";
import {
  clearSignupDraft,
  isEmailVerificationFresh,
  loadSignupDraft,
  saveSignupDraft,
} from "../lib/signupDraftStorage";
import { Icon, type IconName } from "@/components/ui";
import {
  minAgeForAccountType,
  validateSignupDateOfBirth,
} from "../lib/agePolicy";
import { isValidFullName } from "../lib/fullName";
import { useSignUpStyles } from "./signUpStyles";

const EMAIL_RE = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/;

type SignUpStep =
  | "accountType"
  | "category"
  | "profile"
  | "expertProfile"
  | "availability"
  | "verify"
  | "password";

const STEP_ORDER: SignUpStep[] = [
  "accountType",
  "category",
  "profile",
  "expertProfile",
  "availability",
  "verify",
  "password",
];

export function SignUpScreen({ navigation, route }: AuthScreenProps<"SignUp">) {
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
  const [emailAvailable, setEmailAvailable] = useState<boolean | null>(
    isSsoSignup ? true : null
  );
  const emailVerifiedAtRef = useRef<string | undefined>(undefined);
  /** The availability check itself failed (offline, rate limit): not the same as "taken". */
  const [emailCheckError, setEmailCheckError] = useState<string | null>(null);
  const [emailCheckAttempt, setEmailCheckAttempt] = useState(0);
  const [expertProfile, setExpertProfile] = useState<ExpertProfileDraft>(
    emptyExpertProfileDraft
  );
  const [expertAvailability, setExpertAvailability] =
    useState<ExpertAvailabilityDraft>(emptyExpertAvailabilityDraft);
  const [acceptedTermsAndPrivacy, setAcceptedTermsAndPrivacy] = useState(false);
  const deepReferral = useReferralSignupParams();
  const referralCodeParam = (
    route.params?.referralCode ?? deepReferral.referralCode
  )
    ?.trim()
    .toUpperCase();
  const referrerIdParam = (route.params?.referrerId ?? deepReferral.referrerId)?.trim();
  // Partner link opened earlier on this device (kept 30 days), then the editable code field.
  const [storedTouch, setStoredTouch] = useState<ReferralTouch | null>(null);
  const [codeInput, setCodeInput] = useState<string | null>(null); // null = person has not typed
  const [debouncedCode, setDebouncedCode] = useState("");
  useEffect(() => {
    let alive = true;
    void loadReferralTouch().then((t) => alive && setStoredTouch(t));
    return () => {
      alive = false;
    };
  }, []);
  const activeCode = normalizePartnerCode(codeInput ?? (referralCodeParam || storedTouch?.code || ""));
  useEffect(() => {
    const timer = setTimeout(() => setDebouncedCode(activeCode), 400);
    return () => clearTimeout(timer);
  }, [activeCode]);
  // The click id only travels with the code it was issued for.
  const affiliateClickId =
    storedTouch?.aff_click && storedTouch.code === activeCode ? storedTouch.aff_click : undefined;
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
    if (isSsoSignup) {
      setEmailAvailable(true);
      return;
    }
    const trimmed = email.trim().toLowerCase();
    if (!EMAIL_RE.test(trimmed)) {
      setEmailAvailable(trimmed ? false : null);
      return;
    }
    let cancelled = false;
    setEmailAvailable(null);
    setEmailCheckError(null);
    const timer = setTimeout(() => {
      void (async () => {
        try {
          const res = await checkSignupContact("email", { email: trimmed });
          if (cancelled) return;
          setEmailAvailable(Boolean(res.available));
          if (res.available && res.pendingInvite?.hasInvite) {
            setInviteNotice(
              res.pendingInvite.message?.trim() || t("auth.signupPendingInviteNotice")
            );
          } else if (!res.available) {
            if (!suggestedInviteTypeRef.current) setInviteNotice(null);
          } else if (!suggestedInviteTypeRef.current) {
            setInviteNotice(null);
          }
        } catch (e) {
          if (!cancelled) setEmailCheckError(getApiErrorMessage(e));
        }
      })();
    }, 450);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [email, t, isSsoSignup, emailCheckAttempt]);

  const referralResolveQuery = useQuery({
    queryKey: queryKeys.referral.resolve(debouncedCode, referrerIdParam),
    queryFn: async () => {
      if (!debouncedCode) return null;
      // Partner codes first (same order the server attributes them), then member share codes.
      const partner = await fetchAffiliateResolve(debouncedCode);
      if (partner.valid) {
        return {
          referralCode: debouncedCode,
          referrerUserId: "",
          referrerName: partner.partnerName ?? "",
          referrerAccountType: "",
        };
      }
      return fetchReferralResolve(debouncedCode);
    },
    enabled: Boolean(debouncedCode),
    staleTime: 300_000,
  });

  useEffect(() => {
    if (route.params?.prefillEmail && isSsoSignup) {
      setEmail(route.params.prefillEmail);
      setEmailVerified(true);
      setEmailAvailable(true);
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
      const stillVerified =
        Boolean(draft.emailVerified) && isEmailVerificationFresh(draft.emailVerifiedAt);
      if (draft.step) {
        const lapsed = draft.step === "password" && !stillVerified;
        setStep(lapsed ? "verify" : (draft.step as SignUpStep));
      }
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
      if (stillVerified) {
        emailVerifiedAtRef.current = draft.emailVerifiedAt;
        setEmailVerified(true);
      }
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
      emailVerifiedAt: emailVerified ? emailVerifiedAtRef.current : undefined,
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
  // Every step shares one ScrollView, so a new step must start at the top.
  const scrollRef = useRef<ScrollViewInstance>(null);
  useEffect(() => {
    scrollRef.current?.scrollTo({ y: 0, animated: false });
  }, [step]);

  const emailRef = useRef<TextInputInstance>(null);
  const newPasswordRef = useRef<TextInputInstance>(null);
  const confirmPasswordRef = useRef<TextInputInstance>(null);

  const visibleSteps = useMemo(() => {
    let base = isSsoSignup ? STEP_ORDER.filter((s) => s !== "password") : [...STEP_ORDER];
    if (!isTrainerAccount) {
      base = base.filter(
        (s) => s !== "category" && s !== "expertProfile" && s !== "availability"
      );
    }
    return base;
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
    const wasTrainer = payload.account_type === AccountType.TRAINER;
    showLoader(
      wasTrainer ? t("auth.submittingApplication") : t("auth.creatingAccount")
    );
    try {
      if (mode === "sso") {
        await signInAfterSsoSignup(payload);
      } else if (loginPassword) {
        await signInAfterSignup(payload, loginPassword);
      }
      void clearReferralTouch();

      if (wasTrainer) {
        const localPhoto = expertProfile.photoUri;
        if (localPhoto) {
          try {
            await uploadSignupProfilePhoto({
              uri: localPhoto,
              mimeType: expertProfile.photoMime ?? undefined,
              fileSize: expertProfile.photoSize,
            });
          } catch {
            Alert.alert(
              t("auth.applicationSubmittedTitle"),
              t("auth.photoUploadFailedAfterSignup")
            );
          }
        }
        try {
          const slots = payload.available_slots ?? [];
          if (slots.length) await postTrainerSlots(slots);
        } catch {
          /* inventory already created at signup */
        }
        await markExpertApplicationJustSubmitted();
      }

      await clearSignupDraft();
      if (wasTrainer) {
        Alert.alert(
          t("auth.applicationSubmittedTitle"),
          t("auth.applicationSubmittedBody")
        );
      }
    } catch (err) {
      const message = getApiErrorMessage(err);
      // The server only honours an email code for a while; send them back for a new one.
      if (mode === "password" && /verify your email/i.test(message)) {
        setEmailVerified(false);
        setStep("verify");
      }
      Alert.alert(t("auth.signUpFailed"), message);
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
    if (!isValidFullName(fullname)) {
      return t("auth.fullNameInvalid");
    }
    if (!EMAIL_RE.test(email.trim())) return t("auth.emailInvalidShort");
    if (!isSsoSignup && emailAvailable !== true) {
      if (emailAvailable === false) return t("auth.emailAlreadyRegistered");
      return emailCheckError ?? t("auth.checkingEmail");
    }
    // Phone is optional (App Store 5.1.1(v)); validate only when entered.
    if (phoneNational.trim() && !isValidNationalPhone(phoneCountry, phoneNational)) {
      return t("auth.phoneInvalid");
    }
    const ageErr = validateSignupDateOfBirth(dateOfBirth, accountType);
    if (ageErr) {
      return t("auth.agePolicyError", { defaultValue: ageErr });
    }
    return null;
  };

  const expertProfileError = (): string | null => {
    if (!isTrainerAccount) return null;
    const hasPhoto = Boolean(expertProfile.photoUri || ssoPicture);
    if (!hasPhoto) return t("auth.profilePhotoRequired");
    if (expertProfile.about.trim().length < 20) return t("auth.aboutMinError");
    const rate = Number(expertProfile.hourlyRate);
    if (!Number.isFinite(rate) || rate <= 0) return t("auth.hourlyRateInvalid");
    return null;
  };

  const expertAvailabilityError = (): string | null => {
    if (!isTrainerAccount) return null;
    if (countDraftSlots(expertAvailability) <= 0) {
      return t("auth.availabilityRequired");
    }
    return null;
  };

  const verifyError = (): string | null => {
    if (!isSsoSignup && !emailVerified) return t("auth.verifyEmailOtp");
    if (!acceptedTermsAndPrivacy) return t("auth.termsRequired");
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
    if (!acceptedTermsAndPrivacy) return t("auth.termsRequired");
    if (!tcpa) return t("auth.tcpaRequired");
    return null;
  };

  const buildPayload = (usePassword: string, sso?: boolean): SignUpPayload => {
    const seat = accountType;
    const isTrainer = seat === AccountType.TRAINER;
    const rateNum = Number(expertProfile.hourlyRate);
    return {
      fullname: fullname.trim(),
      email: email.trim(),
      password: usePassword,
      mobile_no: phoneNational.trim() ? mobile : undefined,
      account_type: seat,
      date_of_birth: dateOfBirth.trim(),
      category: isTrainer ? (category ?? undefined) : undefined,
      tcpa,
      accepted_terms_and_privacy: acceptedTermsAndPrivacy,
      isGoogleRegister: Boolean(sso && route.params?.ssoProvider === "google"),
      isAppleRegister: Boolean(sso && route.params?.ssoProvider === "apple"),
      sso_signup_token: sso ? route.params?.ssoSignupToken : undefined,
      ...(activeCode ? { referral_code: activeCode } : {}),
      ...(affiliateClickId ? { affiliate_click_id: affiliateClickId } : {}),
      ...(referrerIdParam ? { referrer_id: referrerIdParam } : {}),
      ...(isTrainer
        ? {
            application_complete: true,
            about: expertProfile.about.trim(),
            hourly_rate: rateNum,
            time_zone: expertAvailability.timeZone,
            available_slots: draftToAvailableSlots(expertAvailability),
          }
        : {}),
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
    if (emailCheckError) setEmailCheckAttempt((n) => n + 1);
    const err = profileError();
    if (err) {
      Alert.alert(t("auth.checkFormTitle"), err);
      return;
    }
    setStep(isTrainerAccount ? "expertProfile" : "verify");
  };

  const onContinueFromExpertProfile = () => {
    const err = expertProfileError();
    if (err) {
      Alert.alert(t("auth.checkFormTitle"), err);
      return;
    }
    setStep("availability");
  };

  const onContinueFromAvailability = () => {
    const err = expertAvailabilityError();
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
    if (isTrainerAccount) {
      const expertErr = expertProfileError() || expertAvailabilityError();
      if (expertErr) {
        Alert.alert(t("auth.checkFormTitle"), expertErr);
        return;
      }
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
    if (isTrainerAccount) {
      const expertErr = expertProfileError() || expertAvailabilityError();
      if (expertErr) {
        Alert.alert(t("auth.checkFormTitle"), expertErr);
        return;
      }
    }
    void runSignup(buildPayload(password, false), "password", password);
  };

  const onSocialTokens = async (tokens: { access_token: string; account_type: string }) => {
    showLoader(t("auth.signingIn"));
    try {
      await completeSessionFromTokens(tokens);
      await promptEnableAppUnlock();
    } finally {
      hideLoader();
    }
  };

  const codeField = (
    <FormField
      label={t("auth.partnerCodeLabel", { defaultValue: "Referral or partner code (optional)" })}
      value={codeInput ?? activeCode}
      onChangeText={(v) => setCodeInput(v.replace(/\s+/g, "").toUpperCase().slice(0, 20))}
      autoCapitalize="characters"
      autoCorrect={false}
      maxLength={20}
      returnKeyType="done"
      error={
        activeCode && debouncedCode === activeCode && !referralResolveQuery.isFetching && !referralResolveQuery.data
          ? t("auth.partnerCodeInvalid", {
              defaultValue: "We could not find that code. You can still create your account without it.",
            })
          : undefined
      }
      hint={
        referralResolveQuery.data?.referrerName
          ? t("auth.partnerCodeInvitedBy", {
              defaultValue: "Invited by {{name}}",
              name: referralResolveQuery.data.referrerName,
            })
          : undefined
      }
    />
  );

  const [codeOpen, setCodeOpen] = useState(false);
  const showCodeAtStart = step === visibleSteps[0];

  return (
    <AuthModalChrome>
      <ScreenContainer
        scroll
        scrollRef={scrollRef}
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
            {isTrainerAccount
              ? t("auth.applyAsExpert")
              : t("auth.createAccount")}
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
        {showCodeAtStart ? (
          codeOpen || activeCode ? (
            <View style={{ marginTop: space.md }}>{codeField}</View>
          ) : (
            <Pressable
              onPress={() => setCodeOpen(true)}
              accessibilityRole="button"
              accessibilityState={{ expanded: false }}
              style={{ marginTop: space.md, paddingVertical: space.xs }}
            >
              <Text style={[typography.bodySm, { color: c.primary, fontWeight: "600" }]}>
                {t("auth.partnerCodeToggle", { defaultValue: "Have a referral or partner code?" })}
              </Text>
            </Pressable>
          )
        ) : null}
        <FadeInView index={3} style={styles.progressWrap}>
          <View style={styles.progressHead}>
            <Text style={styles.progressStep}>
              {t("auth.stepProgress", {
                defaultValue: "Step {{current}} of {{total}}",
                current: Math.max(0, visibleSteps.indexOf(step)) + 1,
                total: visibleSteps.length,
              })}
            </Text>
            <Text style={styles.progressLabel}>{stepLabel(t, step, isSsoSignup)}</Text>
          </View>
          <UsageBar pct={((Math.max(0, visibleSteps.indexOf(step)) + 1) / visibleSteps.length) * 100} color={c.brandAccent} height={6} />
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
                icon="person-outline"
                label={t("auth.trainee")}
                selected={accountType === AccountType.TRAINEE}
                onPress={() => {
                  setAccountType(AccountType.TRAINEE);
                  setCategory(null);
                }}
              />
              <TypeChip
                icon="ribbon-outline"
                label={t("auth.trainer")}
                selected={accountType === AccountType.TRAINER}
                onPress={() => {
                  setAccountType(AccountType.TRAINER);
                }}
              />
            </View>
            <Button
              testID="signup-continue"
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
              testID="signup-continue"
              label={t("auth.continue")}
              size="lg"
              onPress={onContinueFromCategory}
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
              testID="signup-fullname"
              label={t("auth.fullName")}
              value={fullname}
              onChangeText={setFullname}
              autoCapitalize="words"
              textContentType="name"
              autoComplete="name"
              returnKeyType="next"
              blurOnSubmit={false}
              onSubmitEditing={() => emailRef.current?.focus()}
              required
            />
            <FormField
              ref={emailRef}
              testID="signup-email"
              label={t("auth.email")}
              textContentType="emailAddress"
              autoComplete="email"
              autoCorrect={false}
              returnKeyType="done"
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
            {!isSsoSignup && emailAvailable === false ? (
              <Text style={[styles.categoryHint, { color: c.danger }]}>
                {t("auth.emailAlreadyRegistered")}
              </Text>
            ) : null}
            {emailCheckError ? (
              <Text style={[styles.categoryHint, { color: c.danger }]}>{emailCheckError}</Text>
            ) : null}
            <PhoneCountryInput
              label={t("auth.phoneOptional", { defaultValue: "Phone number (optional)" })}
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
              testID="signup-continue"
              label={t("auth.continue")}
              size="lg"
              onPress={onContinueFromProfile}
            />
          </Stack>
        ) : null}

        {step === "expertProfile" && isTrainerAccount ? (
          <Stack gap="md">
            <SignupExpertProfileStep
              value={expertProfile}
              onChange={(patch) =>
                setExpertProfile((prev) => ({ ...prev, ...patch }))
              }
              ssoPicture={ssoPicture}
            />
            <Button
              testID="signup-continue"
              label={t("auth.continue")}
              size="lg"
              onPress={onContinueFromExpertProfile}
            />
          </Stack>
        ) : null}

        {step === "availability" && isTrainerAccount ? (
          <Stack gap="md">
            <SignupExpertAvailabilityStep
              value={expertAvailability}
              onChange={(patch) =>
                setExpertAvailability((prev) => ({ ...prev, ...patch }))
              }
            />
            <Button
              testID="signup-continue"
              label={t("auth.continue")}
              size="lg"
              onPress={onContinueFromAvailability}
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
                onVerified={() => {
                  emailVerifiedAtRef.current = new Date().toISOString();
                  setEmailVerified(true);
                }}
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
              isCoach={isTrainerAccount}
              onOpenLegal={(slug) => navigation.navigate("LegalDocument", { slug })}
            />
            <View style={styles.tcpaRow}>
              <Switch
                value={acceptedTermsAndPrivacy}
                onValueChange={setAcceptedTermsAndPrivacy}
                accessibilityLabel={t("auth.termsAcceptA11y")}
              />
              <Text style={styles.tcpaText}>
                {t("auth.termsAcceptLabel")}
                <Text style={{ color: c.danger }}> *</Text>
              </Text>
            </View>
            <View style={styles.tcpaRow}>
              <Switch value={tcpa} onValueChange={setTcpa} />
              <Text style={styles.tcpaText}>
                {t("auth.tcpaConsent")}
                <Text style={{ color: c.danger }}> *</Text>
              </Text>
            </View>
            <Button
              label={
                isSsoSignup
                  ? isTrainerAccount
                    ? t("auth.submitApplication")
                    : t("auth.createAccount")
                  : t("auth.continue")
              }
              size="lg"
              loading={submitting && isSsoSignup}
              onPress={onContinueFromVerify}
            />
          </Stack>
        ) : null}

        {step === "password" ? (
          <Stack gap="md">
            <PasswordRequirements password={password} />
            <FormField
              ref={newPasswordRef}
              label={t("auth.password")}
              value={password}
              onChangeText={setPassword}
              secureTextEntry={!showPassword}
              autoCapitalize="none"
              autoCorrect={false}
              textContentType="newPassword"
              autoComplete="new-password"
              returnKeyType="next"
              blurOnSubmit={false}
              onSubmitEditing={() => confirmPasswordRef.current?.focus()}
              required
              trailing={
                <PasswordVisibilityToggle
                  visible={showPassword}
                  onToggle={() => setShowPassword((v) => !v)}
                />
              }
            />
            <FormField
              ref={confirmPasswordRef}
              label={t("auth.confirmPassword")}
              value={confirmPassword}
              onChangeText={setConfirmPassword}
              secureTextEntry={!showConfirm}
              autoCapitalize="none"
              autoCorrect={false}
              textContentType="newPassword"
              autoComplete="new-password"
              returnKeyType="done"
              required
              trailing={
                <PasswordVisibilityToggle
                  visible={showConfirm}
                  onToggle={() => setShowConfirm((v) => !v)}
                />
              }
            />
            <LegalTermsAcceptance
              isCoach={isTrainerAccount}
              onOpenLegal={(slug) => navigation.navigate("LegalDocument", { slug })}
            />
            <View style={styles.tcpaRow}>
              <Switch
                value={acceptedTermsAndPrivacy}
                onValueChange={setAcceptedTermsAndPrivacy}
                accessibilityLabel={t("auth.termsAcceptA11y")}
              />
              <Text style={styles.tcpaText}>
                {t("auth.termsAcceptLabel")}
                <Text style={{ color: c.danger }}> *</Text>
              </Text>
            </View>
            <View style={styles.tcpaRow}>
              <Switch value={tcpa} onValueChange={setTcpa} />
              <Text style={styles.tcpaText}>
                {t("auth.tcpaConsent")}
                <Text style={{ color: c.danger }}> *</Text>
              </Text>
            </View>
            {codeField}
            <Button
              label={
                isTrainerAccount
                  ? t("auth.submitApplication")
                  : t("auth.createAccount")
              }
              loading={submitting}
              onPress={onSubmit}
              size="lg"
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
    case "expertProfile":
      return t("auth.stepExpertProfile");
    case "availability":
      return t("auth.stepAvailability");
    case "verify":
      return t("auth.stepVerify");
    case "password":
      return isSso ? t("auth.stepFinish") : t("auth.stepPassword");
    default:
      return step;
  }
}

function TypeChip({
  label,
  icon,
  selected,
  onPress,
  disabled = false,
}: {
  label: string;
  icon?: IconName;
  selected: boolean;
  onPress: () => void;
  disabled?: boolean;
}) {
  const c = useThemeColors();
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
      {icon ? <Icon name={icon} size={26} color={selected ? c.brandAccent : c.textMuted} /> : null}
      <Text style={[styles.chipText, selected && styles.chipTextSelected]}>{label}</Text>
    </Pressable>
  );
}
