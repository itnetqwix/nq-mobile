import * as ImagePicker from "expo-image-picker";
import React from "react";
import { Alert, Pressable, Text, View } from "react-native";
import { Avatar, FormField } from "../../../components/ui";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { isProfileImageTooLarge } from "../../../lib/profileImage";
import { space, typography, useThemeColors } from "../../../theme";
import { Icon } from "@/components/ui";
import { useSignUpStyles } from "../screens/signUpStyles";

export type ExpertProfileDraft = {
  about: string;
  hourlyRate: string;
  photoUri: string | null;
  photoMime: string | null;
  photoSize: number | null;
};

type Props = {
  value: ExpertProfileDraft;
  onChange: (patch: Partial<ExpertProfileDraft>) => void;
  /** SSO may already provide a remote photo URL. */
  ssoPicture?: string;
};

export function emptyExpertProfileDraft(): ExpertProfileDraft {
  return {
    about: "",
    hourlyRate: "",
    photoUri: null,
    photoMime: null,
    photoSize: null,
  };
}

export function SignupExpertProfileStep({
  value,
  onChange,
  ssoPicture = "",
}: Props) {
  const { t } = useAppTranslation();
  const c = useThemeColors();
  const styles = useSignUpStyles();
  const preview = value.photoUri || ssoPicture || undefined;

  const pickPhoto = async () => {
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== "granted") {
      Alert.alert(t("profile.permissionTitle"), t("profile.permissionLibrary"));
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.85,
    });
    if (result.canceled || !result.assets?.[0]?.uri) return;
    const asset = result.assets[0];
    if (isProfileImageTooLarge(asset.fileSize)) {
      Alert.alert(t("profile.photoTooLargeTitle"), t("profile.photoTooLargeBody"));
      return;
    }
    onChange({
      photoUri: asset.uri,
      photoMime: asset.mimeType ?? "image/jpeg",
      photoSize: asset.fileSize ?? null,
    });
  };

  return (
    <View style={{ gap: space.md }}>
      <Text style={styles.sectionLabel}>{t("auth.expertProfileTitle")}</Text>
      <Text style={styles.categoryHint}>{t("auth.expertProfileHint")}</Text>

      <Pressable
        onPress={() => void pickPhoto()}
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: space.md,
          paddingVertical: space.xs,
        }}
        accessibilityRole="button"
        accessibilityLabel={t("auth.uploadProfilePhoto")}
      >
        {preview ? (
          <Avatar uri={preview} name="Expert" size="lg" />
        ) : (
          <View
            style={{
              width: 72,
              height: 72,
              borderRadius: 36,
              backgroundColor: c.surfaceMuted,
              borderWidth: 1,
              borderColor: c.border,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Icon name="camera-outline" size={28} color={c.textMuted} />
          </View>
        )}
        <View style={{ flex: 1 }}>
          <Text style={[typography.body, { color: c.brandAccent, fontWeight: "700" }]}>
            {preview ? t("auth.changeProfilePhoto") : t("auth.uploadProfilePhoto")}
          </Text>
          <Text style={[typography.caption, { color: c.textMuted, marginTop: 4 }]}>
            {t("auth.profilePhotoRequiredHint")}
          </Text>
        </View>
      </Pressable>

      <FormField
        label={t("auth.aboutYou")}
        value={value.about}
        onChangeText={(about) => onChange({ about })}
        multiline
        numberOfLines={4}
        textAlignVertical="top"
        inputStyle={{ minHeight: 110 }}
        required
      />
      <Text style={styles.categoryHint}>{t("auth.aboutMinHint")}</Text>

      <FormField
        label={t("auth.hourlyRateUsd")}
        value={value.hourlyRate}
        onChangeText={(hourlyRate) => onChange({ hourlyRate })}
        keyboardType="decimal-pad"
        required
      />
    </View>
  );
}
