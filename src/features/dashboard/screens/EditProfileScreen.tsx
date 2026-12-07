import { useNavigation, usePreventRemove, useRoute } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, View, type TextInputInstance } from "react-native";
import {
  Button,
  Card,
  FormField,
  HelpBubble,
  MonthYearDobField,
  ScreenContainer,
  SectionHeader,
} from "../../../components/ui";
import { ProfileAvatar } from "../../../components/ui/ProfileAvatar";
import { AccountType } from "../../../constants/accountType";
import { getApiErrorMessage } from "../../../lib/http/getApiErrorMessage";
import { useAvatarCacheBust } from "../../../lib/avatarCacheBust";
import type { MenuStackParamList } from "../../../navigation/types";
import { openShellSurface } from "../../../navigation/openShellSurface";
import { space, typography, useThemeColors, useThemedStyles, radii } from "../../../theme";
import { useAuth } from "../../auth/context/AuthContext";
import {
  postUpdateMobileNumber,
  putProfile,
  type ProfileUpdate,
} from "../../home/api/homeApi";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import {
  buildSocialLinksPayload,
  getSocialLinksFromUser,
  isValidSocialUrl,
} from "../../../lib/social/socialLinks";
import {
  toMonthYearValue,
  validateSignupDateOfBirth,
} from "../../auth/lib/agePolicy";
import { isPhone } from "../../../lib/forms/validators";
import { FeaturedMediaSection } from "../components/trainer/FeaturedMediaSection";
import { useProfilePictureUpload } from "../hooks/useProfilePictureUpload";

const HOURLY_RATE_MIN = 10;
const HOURLY_RATE_MAX = 999;

function resolveHourlyRateFromUser(user: Record<string, unknown> | null | undefined): string {
  if (!user) return "";
  const extra = user.extraInfo as Record<string, unknown> | undefined;
  const fromExtra = extra?.hourly_rate;
  const fromRoot = user.hourly_rate;
  const raw = fromExtra ?? fromRoot;
  if (raw == null || raw === "") return "";
  return String(raw);
}

import { Icon } from "@/components/ui";
import { fetchEnhancedBio } from "../../ai/aiApi";
import { ensureAiConsent } from "../../ai/aiConsent";

const LONG_TEXT_MAX = 1000;
const SOCIAL = [
  ["instagram", "Instagram", "instagram.com/you or @handle", "instagram"],
  ["facebook", "Facebook", "facebook.com/you", "fb"],
  ["website", "Website", "yoursite.com", "slack"],
  ["twitter", "X / Twitter", "x.com/you or @handle", "twitter"],
  ["linkedin", "LinkedIn", "linkedin.com/in/you", "google"],
] as const;

export function EditProfileScreen() {
  const { t } = useAppTranslation();
  const c = useThemeColors();
  const styles = useThemedStyles((palette) => StyleSheet.create({
  avatarSection: {
    alignItems: "center",
    paddingBottom: 24,
    paddingTop: space.sm,
    backgroundColor: palette.surfaceBrandWash,
    borderRadius: radii.xl,
    width: "100%",
    marginBottom: space.md,
  },
  avatarWrap: { position: "relative" },
  avatarImg: { width: 96, height: 96, borderRadius: 48, backgroundColor: palette.surfaceMuted },
  cameraBadge: {
    position: "absolute",
    bottom: 0,
    right: 0,
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: palette.surfaceElevated,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1.5,
    borderColor: palette.brandAccent,
  },
  changePhotoText: {
    ...typography.label,
    color: palette.brandAccent,
    marginTop: space.xs,
  },
  photoHint: {
    ...typography.caption,
    color: palette.textMuted,
    marginTop: 4,
    textAlign: "center",
  },
  sectionCard: {
    marginBottom: space.sm,
    backgroundColor: palette.surfaceElevated,
    borderRadius: radii.xl,
  },
  fieldStack: { gap: space.md },
  enhanceBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 10,
    paddingHorizontal: 16,
    backgroundColor: palette.brandAccentSubtle,
    borderRadius: 20,
    gap: 6,
    marginTop: 4,
  },
  enhanceBtnText: {
    ...typography.label,
    color: palette.brandAccent,
  },
  publicLinksHint: {
    ...typography.bodySm,
    marginBottom: space.sm,
    lineHeight: 20,
  },
}));

  const { user, accountType, refreshUser } = useAuth();
  const navigation = useNavigation<NativeStackNavigationProp<MenuStackParamList>>();
  const isTrainer = accountType === AccountType.TRAINER;
  const [enhancing, setEnhancing] = useState(false);
  const {
    pickAndUpload: pickAndUploadAvatar,
    uploading: avatarUploading,
    localAvatar,
  } = useProfilePictureUpload();
  const route = useRoute<any>();
  const focusField = route.params?.focusField;
  const hourlyRateInputRef = React.useRef<TextInputInstance>(null);

  useEffect(() => {
    if (focusField === "hourly_rate") {
      setTimeout(() => {
        hourlyRateInputRef.current?.focus();
      }, 400);
    }
  }, [focusField]);
  const cacheBust = useAvatarCacheBust();

  const initial = useMemo(() => {
    const extra = (user?.extraInfo as Record<string, unknown> | undefined) ?? {};
    const links = getSocialLinksFromUser(user as Record<string, unknown> | null);
    const dob = toMonthYearValue(user?.date_of_birth);
    return {
      fullname: (user?.fullname as string) || (user?.fullName as string) || "",
      bio:
        (user?.bio as string) ||
        (typeof extra.about === "string" ? extra.about : "") ||
        (typeof extra.bio === "string" ? extra.bio : "") ||
        "",
      teaching_style: typeof extra.teaching_style === "string" ? extra.teaching_style : "",
      curriculum: typeof extra.curriculum === "string" ? extra.curriculum : "",
      mobile_no: (user?.mobile_no as string) || "",
      date_of_birth: dob ? `${dob}-01` : "",
      hourly_rate: resolveHourlyRateFromUser(user as Record<string, unknown> | null),
      instagram: links.instagram ?? "",
      facebook: links.fb ?? "",
      website: links.slack ?? "",
      twitter: links.twitter ?? "",
      linkedin: links.google ?? "",
    };
  }, [user]);

  type Form = typeof initial;
  const [form, setForm] = useState<Form>(initial);
  const [busy, setBusy] = useState(false);
  const [showErrors, setShowErrors] = useState(false);
  const [saved, setSaved] = useState(false);
  const set = (key: keyof Form) => (value: string) => setForm((f) => ({ ...f, [key]: value }));

  // A refresh (photo or media upload) updates untouched fields only.
  const previousInitial = useRef(initial);
  useEffect(() => {
    const before = previousInitial.current;
    previousInitial.current = initial;
    setForm((current) => {
      const next = { ...current };
      for (const key of Object.keys(initial) as (keyof Form)[]) {
        if (current[key] === before[key]) next[key] = initial[key];
      }
      return next;
    });
  }, [initial]);

  const dirty = (Object.keys(initial) as (keyof Form)[]).some((k) => form[k] !== initial[k]);

  usePreventRemove(dirty && !saved, ({ data }) => {
    Alert.alert(t("trainerProfile.discardTitle"), undefined, [
      { text: t("trainerProfile.keepEditing"), style: "cancel" },
      { text: t("trainerProfile.discard"), style: "destructive", onPress: () => navigation.dispatch(data.action) },
    ]);
  });
  useEffect(() => {
    if (saved) navigation.goBack();
  }, [saved, navigation]);

  const social = buildSocialLinksPayload(form);
  const errors: Partial<Record<keyof Form, string>> = {};
  if (!form.fullname.trim()) errors.fullname = t("profile.nameRequiredBody");
  if (form.mobile_no.trim() && form.mobile_no !== initial.mobile_no && !isPhone(form.mobile_no)) {
    errors.mobile_no = t("profile.errPhone");
  }
  for (const [key, , , stored] of SOCIAL) {
    const url = social[stored];
    if (form[key].trim() && (/\s/.test(form[key].trim()) || !url || !isValidSocialUrl(url))) {
      errors[key] = t("profile.errLink");
    }
  }
  const rate = form.hourly_rate.trim() ? Number(form.hourly_rate) : null;
  if (isTrainer && rate !== null && !(rate >= HOURLY_RATE_MIN && rate <= HOURLY_RATE_MAX)) {
    errors.hourly_rate = t("profile.hourlyRateRange", { min: HOURLY_RATE_MIN, max: HOURLY_RATE_MAX });
  }
  const ageErr = validateSignupDateOfBirth(form.date_of_birth, isTrainer ? "Trainer" : "Trainee");
  if (ageErr) errors.date_of_birth = ageErr;
  /** Links and rate are flagged as you type; the rest after the first Save. */
  const errorFor = (key: keyof Form) => (showErrors || form[key] !== initial[key] ? errors[key] : undefined);

  const save = async () => {
    if (Object.keys(errors).length) {
      setShowErrors(true);
      Alert.alert(t("profile.saveFailedTitle"), Object.values(errors)[0]);
      return;
    }
    setBusy(true);
    try {
      const existingExtra = ((user as Record<string, unknown>)?.extraInfo as Record<string, unknown>) ?? {};
      const existingSocial = (existingExtra.social_media_links as Record<string, unknown>) ?? {};
      const profile: ProfileUpdate = {
        fullname: form.fullname.trim(),
        date_of_birth: form.date_of_birth.trim(),
        bio: form.bio.trim(),
        extraInfo: {
          ...existingExtra,
          about: form.bio.trim(),
          teaching_style: form.teaching_style.trim(),
          curriculum: form.curriculum.trim(),
          social_media_links: {
            ...existingSocial,
            fb: social.fb ?? "",
            instagram: social.instagram ?? "",
            slack: social.slack ?? "",
            twitter: social.twitter ?? "",
            google: social.google ?? "",
          },
        },
      };
      if (isTrainer && rate !== null) {
        profile.extraInfo = { ...profile.extraInfo, hourly_rate: rate };
        profile.hourly_rate = String(rate);
      }
      await putProfile(isTrainer ? "Trainer" : "Trainee", profile);
      const mobile = form.mobile_no.trim();
      if (mobile && mobile !== initial.mobile_no) {
        try {
          await postUpdateMobileNumber(mobile);
        } catch (e) {
          Alert.alert(t("profile.mobileNotUpdatedTitle"), getApiErrorMessage(e, t("profile.mobileNotUpdatedBody")));
        }
      }
      await refreshUser();
      Alert.alert(t("profile.savedTitle"), t("profile.savedBody"));
      setSaved(true);
    } catch (e) {
      Alert.alert(t("profile.saveFailedTitle"), getApiErrorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const longText = (key: "bio" | "teaching_style" | "curriculum", label: string, placeholder: string) => (
    <FormField
      label={label}
      value={form[key]}
      onChangeText={set(key)}
      placeholder={placeholder}
      multiline
      maxLength={Math.max(LONG_TEXT_MAX, initial[key].length)}
      hint={`${form[key].length} / ${LONG_TEXT_MAX}`}
      inputStyle={{ minHeight: 96, textAlignVertical: "top" }}
    />
  );

  const displayName = initial.fullname || t("profile.userDefault");

  return (
    <ScreenContainer scroll padding="md" background={c.surface} clearFloatingTabBar>
      <View style={styles.avatarSection}>
        <Pressable onPress={pickAndUploadAvatar} disabled={avatarUploading} style={styles.avatarWrap}>
          <ProfileAvatar
            uri={localAvatar ?? undefined}
            user={localAvatar ? undefined : (user as Record<string, unknown>)}
            name={displayName}
            size={96}
            cacheBust={localAvatar ? undefined : cacheBust}
          />
          <View style={styles.cameraBadge}>
            {avatarUploading ? (
              <ActivityIndicator size={14} color={c.danger} />
            ) : (
              <Icon name="create-outline" size={16} color={c.danger} />
            )}
          </View>
        </Pressable>
        <Pressable onPress={pickAndUploadAvatar} disabled={avatarUploading}>
          <Text style={styles.changePhotoText}>
            {avatarUploading ? t("profile.uploadingPhoto") : t("profile.changePhoto")}
          </Text>
        </Pressable>
        <Text style={styles.photoHint}>{t("profile.photoMaxSizeHint")}</Text>
      </View>

      <SectionHeader label={t("profile.identitySection")} variant="title" />
      <Card variant="outlined" padding="md" style={styles.sectionCard}>
        <View style={styles.fieldStack}>
          <FormField
            label={t("profile.fullNameLabel")}
            value={form.fullname}
            onChangeText={set("fullname")}
            placeholder={t("profile.fullNamePlaceholder")}
            autoCapitalize="words"
            textContentType="name"
            maxLength={80}
            required
            error={errorFor("fullname")}
          />
          <FormField
            label={t("profile.mobileLabel")}
            value={form.mobile_no}
            onChangeText={set("mobile_no")}
            placeholder={t("profile.mobilePlaceholder")}
            keyboardType="phone-pad"
            textContentType="telephoneNumber"
            maxLength={20}
            error={errorFor("mobile_no")}
          />
          <FormField
            label={t("profile.emailLabel")}
            value={(user?.email as string) ?? ""}
            editable={false}
            hint={t("profile.emailLockedHint")}
            trailing={<Icon name="lock-closed-outline" size={16} color={c.textMuted} />}
          />
          {/* DOB — month + year only (matches signup). */}
          <MonthYearDobField
            label={t("profile.dobLabel")}
            value={form.date_of_birth}
            onChange={set("date_of_birth")}
            defaultYear=""
          />
          {errorFor("date_of_birth") ? (
            <Text style={[typography.caption, { color: c.danger }]}>{errorFor("date_of_birth")}</Text>
          ) : null}
        </View>
      </Card>

      {isTrainer && (
        <>
          <SectionHeader label={t("profile.trainerSection")} variant="title" />
          <Card variant="outlined" padding="md" style={styles.sectionCard}>
            <View style={styles.fieldStack}>
              <FormField
                ref={hourlyRateInputRef}
                label={t("profile.hourlyRateLabel")}
                value={form.hourly_rate}
                onChangeText={(v) => set("hourly_rate")(v.replace(/[^\d.]/g, ""))}
                placeholder={t("profile.hourlyRatePlaceholder")}
                keyboardType="decimal-pad"
                leading={<Text style={[typography.bodyMd, { color: c.textMuted }]}>$</Text>}
                hint={t("profile.hourlyRateRange", { min: HOURLY_RATE_MIN, max: HOURLY_RATE_MAX })}
                error={errorFor("hourly_rate")}
              />
              {longText("bio", t("profile.bioLabel"), t("profile.bioPlaceholder"))}
              {longText("teaching_style", t("expertProfile.teachingStyle"), t("profile.teachingStylePlaceholder"))}
              {longText("curriculum", t("expertProfile.curriculum"), t("profile.curriculumPlaceholder"))}
              <Pressable
                onPress={() =>
                  openShellSurface(navigation, { surfaceId: "professionalProfile" })
                }
                style={styles.enhanceBtn}
              >
                <Icon name="ribbon-outline" size={16} color={c.brandAccent} />
                <Text style={styles.enhanceBtnText}>{t("trainerProfile.editProfessional")}</Text>
              </Pressable>
              <Pressable
                onPress={async () => {
                  try {
                    if (!(await ensureAiConsent())) return;
                    setEnhancing(true);
                    const r = await fetchEnhancedBio();
                    if (r?.enhancedBio) {
                      Alert.alert(
                        t("profile.aiBioTitle"),
                        r.enhancedBio,
                        [
                          { text: t("common.cancel"), style: "cancel" },
                          { text: t("profile.apply"), onPress: () => set("bio")(r.enhancedBio) },
                        ]
                      );
                    }
                  } catch {
                    Alert.alert(t("common.error"), t("profile.enhanceError"));
                  } finally {
                    setEnhancing(false);
                  }
                }}
                style={[styles.enhanceBtn, enhancing && { opacity: 0.6 }]}
                disabled={enhancing}
              >
                {enhancing ? (
                  <ActivityIndicator size="small" color={c.brandAccent} />
                ) : (
                  <Icon name="sparkles" size={16} color={c.brandAccent} />
                )}
                <Text style={styles.enhanceBtnText}>
                  {enhancing ? t("profile.enhancing") : t("profile.enhanceWithAi")}
                </Text>
              </Pressable>
            </View>
          </Card>
        </>
      )}

      <SectionHeader
        label={t("profile.publicLinksSection", { defaultValue: "Public links" })}
      />
      <Card variant="outlined" padding="md" style={styles.sectionCard}>
        <Text style={[styles.publicLinksHint, { color: c.textMuted }]}>
          {t("profile.publicLinksHint", {
            defaultValue:
              "Instagram, Facebook, X, LinkedIn, and your website appear on your profile. Anyone viewing you can tap to open them.",
          })}
        </Text>
        <View style={styles.fieldStack}>
          {SOCIAL.map(([key, name, example]) => (
            <FormField
              key={key}
              label={t(`profile.${key}Label`, { defaultValue: name })}
              value={form[key]}
              onChangeText={set(key)}
              placeholder={t(`profile.${key}Placeholder`, { defaultValue: example })}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="url"
              maxLength={200}
              clearable
              error={errorFor(key)}
            />
          ))}
        </View>
      </Card>

      {isTrainer ? (
        <>
          <SectionHeader
            label={t("profile.featuredMediaSection", { defaultValue: "Featured media" })}
          />
          <FeaturedMediaSection
            user={user as Record<string, unknown> | null}
            onUpdated={refreshUser}
          />
        </>
      ) : null}

      {!isTrainer && (
        <>
          <SectionHeader label={t("profile.aboutSection", { defaultValue: "About you" })} variant="title" />
          <Card variant="outlined" padding="md" style={styles.sectionCard}>
            {longText("bio", t("profile.bioLabel"), t("profile.bioPlaceholder"))}
          </Card>
        </>
      )}

      <Button
        label={t("profile.saveChanges")}
        leftIcon="checkmark"
        loading={busy}
        disabled={!dirty}
        onPress={save}
        size="lg"
        style={{ marginTop: space.md, marginBottom: space.lg }}
      />
    </ScreenContainer>
  );
}


