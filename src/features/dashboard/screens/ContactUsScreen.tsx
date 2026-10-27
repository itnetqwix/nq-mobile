import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import React, { useState } from "react";
import {
  Alert,
  Linking,
  StyleSheet,
  Text,
  View,
} from "react-native";
import {
  Button,
  Card,
  FormField,
  GroupedRows,
  KeyboardAwareScrollScreen,
  ListRow,
  StaggerIn,
} from "../../../components/ui";
import { radii, space, typography, useThemeColors, useThemedStyles } from "../../../theme";
import { useAuth } from "../../auth/context/AuthContext";
import { postWriteUs } from "../../home/api/homeApi";
import { getApiErrorMessage } from "../../../lib/http/getApiErrorMessage";
import { useSubmitGuard } from "../../../lib/timing";
import type { MenuStackParamList } from "../../../navigation/types";
import { useAppTranslation } from "@/i18n/useAppTranslation";

/**
 * Web parity: this is the trainee/trainer "Contact Us" hub. It has TWO entries (same as
 * `nq-frontend-main/app/components/contactUs/index.jsx`):
 *   1) Write Us → `POST /user/write-us` with `{ name, email, phone_number, subject, description }`.
 *   2) Report a technical issue / Request a refund → opens the session-picker shell,
 *      which then posts to `/user/raise-concern`.
 */
export function ContactUsScreen() {
  const { t } = useAppTranslation();
  const c = useThemeColors();
  const styles = useContactStyles();
  const navigation = useNavigation<NativeStackNavigationProp<MenuStackParamList>>();
  const { user } = useAuth();

  const presetName = (user?.fullname as string) ?? (user?.fullName as string) ?? "";
  const presetEmail = (user?.email as string) ?? "";
  const presetPhone = (user?.mobile_no as string) ?? (user?.phone as string) ?? "";

  const [name, setName] = useState(presetName);
  const [email, setEmail] = useState(presetEmail);
  const [phone, setPhone] = useState(presetPhone);
  const [subject, setSubject] = useState("");
  const [description, setDescription] = useState("");
  const { submitting: loading, guard: guardSubmit } = useSubmitGuard();

  const handleSubmit = async () => {
    await guardSubmit(async () => {
      if (!subject.trim() || !description.trim()) {
        Alert.alert(t("support.requiredTitle"), t("support.requiredBody"));
        return;
      }
      try {
        await postWriteUs({
          name: name.trim() || presetName,
          email: (email.trim() || presetEmail).toLowerCase(),
          phone_number: phone.trim() || presetPhone,
          subject: subject.trim(),
          description: description.trim(),
        });
        Alert.alert(t("support.sentTitle"), t("support.sentBody"));
        setSubject("");
        setDescription("");
      } catch (e) {
        Alert.alert(t("common.error"), getApiErrorMessage(e, t("support.sendFailed")));
      }
    });
  };

  return (
    <KeyboardAwareScrollScreen style={styles.root} contentContainerStyle={styles.content}>
        <StaggerIn index={1}>
          <Card variant="outlined" padding={0} style={styles.groupCard}>
            <GroupedRows inset={space.md + 36 + space.md}>
              <ListRow
                icon="mail-outline"
                title="support@netqwix.com"
                subtitle={t("support.emailRowHint", { defaultValue: "Email us" })}
                onPress={() => void Linking.openURL("mailto:support@netqwix.com")}
              />
              <ListRow
                icon="globe-outline"
                title="www.netqwix.com"
                subtitle={t("support.webRowHint", { defaultValue: "Visit our website" })}
                onPress={() => void Linking.openURL("https://www.netqwix.com")}
              />
              <ListRow
                icon="alert-circle-outline"
                iconTint={c.warning}
                title={t("support.altTitle")}
                subtitle={t("support.altSub")}
                onPress={() => navigation.navigate("ShellSurface", { surfaceId: "reportIssue" })}
              />
            </GroupedRows>
          </Card>
        </StaggerIn>

        <StaggerIn index={2} style={styles.tipsCard}>
          <Text style={styles.tipsTitle}>{t("support.tipsTitle")}</Text>
          <Text style={styles.tipsBody}>{t("support.tipsBody")}</Text>
        </StaggerIn>

        <View style={styles.form}>
          <Text style={styles.formTitle}>{t("support.formTitle")}</Text>

          <FormField
            label={t("support.nameLabel")}
            value={name}
            onChangeText={setName}
            placeholder={t("support.namePlaceholder")}
          />
          <FormField
            label={t("support.emailLabel")}
            value={email}
            onChangeText={setEmail}
            placeholder={t("support.emailPlaceholder")}
            autoCapitalize="none"
            keyboardType="email-address"
          />
          <FormField
            label={t("support.phoneLabel")}
            value={phone}
            onChangeText={setPhone}
            placeholder={t("support.phonePlaceholder")}
            keyboardType="phone-pad"
          />
          <FormField
            label={t("support.subjectLabel")}
            value={subject}
            onChangeText={setSubject}
            placeholder={t("support.subjectPlaceholder")}
            returnKeyType="next"
          />
          <FormField
            label={t("support.descriptionLabel")}
            value={description}
            onChangeText={setDescription}
            placeholder={t("support.descriptionPlaceholder")}
            multiline
            numberOfLines={6}
            inputStyle={styles.textarea}
          />

          <Button
            label={loading ? t("support.sending") : t("support.sendMessage")}
            onPress={handleSubmit}
            disabled={loading}
            loading={loading}
            style={{ marginTop: space.sm }}
          />
        </View>

    </KeyboardAwareScrollScreen>
  );
}

function useContactStyles() {
  return useThemedStyles((palette) =>
    StyleSheet.create({
      root: { flex: 1, backgroundColor: palette.background },
      content: { padding: space.md, gap: space.md, paddingBottom: space.xl },
      groupCard: { borderRadius: radii.xl, overflow: "hidden" },
      tipsCard: {
        backgroundColor: palette.surfaceMuted ?? palette.surface,
        borderRadius: radii.xl,
        padding: space.md,
        borderWidth: StyleSheet.hairlineWidth,
        borderColor: palette.border,
      },
      tipsTitle: { ...typography.subtitle, color: palette.textHeading, marginBottom: 6 },
      tipsBody: { ...typography.bodySm, color: palette.textSecondary, lineHeight: 20 },
      form: {
        backgroundColor: palette.surfaceElevated,
        borderRadius: radii.xl,
        padding: space.md,
        gap: space.sm,
        borderWidth: StyleSheet.hairlineWidth,
        borderColor: palette.border,
      },
      formTitle: { ...typography.titleSm, color: palette.textHeading, marginBottom: 4 },
      textarea: { minHeight: 120 },
    })
  );
}
