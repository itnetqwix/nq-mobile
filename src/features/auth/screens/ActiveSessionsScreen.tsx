import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import {
  Card,
  MorphRefreshScrollSurface,
  ScreenContainer,
  SectionHeader,
  Skeleton,
  SkeletonGroup,
} from "../../../components/ui";
import { space, typography, useThemeColors } from "../../../theme";
import {
  fetchAuthSessions,
  revokeAuthSession,
  revokeOtherAuthSessions,
  type AuthSessionRow,
} from "../api/authSessionsApi";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { useAuth } from "../context/AuthContext";
import { whileSigningOut } from "../../../lib/auth/authSessionGuard";
import { Icon, type IconName } from "@/components/ui";
import { getApiErrorMessage } from "../../../lib/http/getApiErrorMessage";
import {
  registerDevicePushToken,
  unregisterDevicePushToken,
} from "../../notifications/pushTokens";

function formatWhen(iso: string): string | null {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function clientIcon(session: AuthSessionRow): IconName {
  if (session.platform === "ios" || session.platform === "android") return "phone-portrait-outline";
  if (session.clientType === "desktop") return "laptop-outline";
  if (session.clientType === "web") return "globe-outline";
  return "hardware-chip-outline";
}

function loginMethodLabel(method: string, t: (key: string) => string): string {
  if (method === "google") return "Google";
  if (method === "apple") return "Apple";
  if (method === "password") return t("activeSessions.methodPassword");
  if (method === "magic-link") return t("activeSessions.methodMagicLink");
  return t("activeSessions.methodOther");
}

export function ActiveSessionsScreen() {
  const { t } = useAppTranslation();
  const c = useThemeColors();
  const { signOut } = useAuth();
  const [sessions, setSessions] = useState<AuthSessionRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [revokingOthers, setRevokingOthers] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setError(null);
    try {
      const rows = await fetchAuthSessions();
      setSessions(rows);
    } catch (e: unknown) {
      setError(getApiErrorMessage(e, t("activeSessions.loadError")));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleRevoke = (session: AuthSessionRow) => {
    Alert.alert(
      session.isCurrent ? t("activeSessions.signOutDeviceTitle") : t("activeSessions.removeSessionTitle"),
      session.isCurrent
        ? t("activeSessions.signOutDeviceBody")
        : t("activeSessions.removeSessionBody", { device: session.deviceLabel }),
      [
        { text: t("common.cancel"), style: "cancel" },
        {
          text: session.isCurrent ? t("activeSessions.signOut") : t("activeSessions.remove"),
          style: "destructive",
          onPress: async () => {
            setBusyId(session.id);
            try {
              if (session.isCurrent) {
                await whileSigningOut(async () => {
                  // Ending this session also ends the right to remove its push token, so do that first.
                  await unregisterDevicePushToken();
                  await revokeAuthSession(session.id);
                  await signOut();
                });
                return;
              }
              await revokeAuthSession(session.id);
              await load(true);
            } catch (e: unknown) {
              if (session.isCurrent) void registerDevicePushToken();
              Alert.alert(
                t("auth.activeSessions"),
                getApiErrorMessage(e, t("activeSessions.sessionError"))
              );
            } finally {
              setBusyId(null);
            }
          },
        },
      ]
    );
  };

  const handleRevokeOthers = () => {
    const others = sessions.filter((s) => !s.isCurrent);
    if (others.length === 0) {
      Alert.alert(t("auth.activeSessions"), t("activeSessions.noOthers"));
      return;
    }
    Alert.alert(
      t("activeSessions.signOutOthersTitle"),
      t("activeSessions.signOutOthersBody", { count: others.length }),
      [
        { text: t("common.cancel"), style: "cancel" },
        {
          text: t("activeSessions.signOutOthers"),
          style: "destructive",
          onPress: async () => {
            setRevokingOthers(true);
            try {
              await revokeOtherAuthSessions();
              await load(true);
            } catch (e: unknown) {
              Alert.alert(
                t("auth.activeSessions"),
                getApiErrorMessage(e, t("activeSessions.signOutOthersError"))
              );
            } finally {
              setRevokingOthers(false);
            }
          },
        },
      ]
    );
  };

  const styles = StyleSheet.create({
    intro: {
      ...typography.body,
      color: c.textSecondary,
      marginBottom: space.md,
      lineHeight: 22,
    },
    card: { marginBottom: space.sm },
    row: { padding: space.md },
    titleRow: { flexDirection: "row", alignItems: "center", gap: space.sm },
    title: { ...typography.subtitle, color: c.textPrimary, flex: 1 },
    badge: {
      backgroundColor: c.brandAccentSubtle,
      paddingHorizontal: space.sm,
      paddingVertical: 2,
      borderRadius: 6,
    },
    badgeText: { ...typography.captionStrong, color: c.brandAccent },
    meta: { ...typography.caption, color: c.textMuted, marginTop: 4 },
    sessionId: { ...typography.caption, color: c.textMuted, marginTop: 6, fontFamily: "monospace" },
    revoke: { marginTop: space.sm, alignSelf: "flex-start" },
    revokeText: { ...typography.label, color: c.error },
    center: { flex: 1, justifyContent: "center", alignItems: "center", padding: space.xl },
    error: { ...typography.body, color: c.error, textAlign: "center", marginBottom: space.md },
    retry: { ...typography.label, color: c.brandAccent },
    footerBtn: {
      padding: space.md,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: c.border,
      alignItems: "center",
    },
    footerBtnText: { ...typography.bodyMdStrong, color: c.error },
  });

  return (
    <ScreenContainer
      scroll={false}
      clearFloatingTabBar
      footer={
        sessions.some((s) => !s.isCurrent) ? (
          <Pressable
            style={styles.footerBtn}
            onPress={handleRevokeOthers}
            disabled={revokingOthers}
          >
            {revokingOthers ? (
              <ActivityIndicator color={c.error} />
            ) : (
              <Text style={styles.footerBtnText}>{t("activeSessions.revokeAllOthers")}</Text>
            )}
          </Pressable>
        ) : null
      }
    >
      <MorphRefreshScrollSurface
        onRefresh={() => void load(true)}
        externalRefreshing={refreshing}
        tintColor={c.brandAccent}
      >
        {({ refreshControl, onScroll, scrollEventThrottle }) => (
      <ScrollView
        contentContainerStyle={{ padding: space.md, paddingBottom: space.lg }}
        refreshControl={refreshControl}
        onScroll={onScroll}
        scrollEventThrottle={scrollEventThrottle}
      >
        <Text style={styles.intro}>
          {t("activeSessions.intro")}
        </Text>

        {loading && !refreshing ? (
          <SkeletonGroup
            count={3}
            gap={space.md}
            renderRow={() => <Skeleton width="100%" height={96} radius={12} />}
          />
        ) : error ? (
          <View style={styles.center}>
            <Text style={styles.error}>{error}</Text>
            <Pressable onPress={() => void load()}>
              <Text style={styles.retry}>{t("common.tryAgain")}</Text>
            </Pressable>
          </View>
        ) : (
          <>
            <SectionHeader label={t("activeSessions.listHeader", { total: sessions.length })} />
            {sessions.map((session) => (
              <Card key={session.id} variant="outlined" style={styles.card} padding={0}>
                <View style={styles.row}>
                  <View style={styles.titleRow}>
                    <Icon name={clientIcon(session)} size={22} color={c.iconPrimary} />
                    <Text style={styles.title}>{session.deviceLabel}</Text>
                    {session.isCurrent ? (
                      <View style={styles.badge}>
                        <Text style={styles.badgeText}>{t("activeSessions.thisDevice")}</Text>
                      </View>
                    ) : null}
                  </View>
                  <Text style={styles.meta}>
                    {loginMethodLabel(session.loginMethod, t)} · {session.ipAddress}
                  </Text>
                  <Text style={styles.meta}>
                    {t("activeSessions.signedIn", {
                      when: formatWhen(session.createdAt) ?? t("activeSessions.unknownTime"),
                    })}
                  </Text>
                  <Text style={styles.meta}>
                    {t("activeSessions.lastActive", {
                      when: formatWhen(session.lastUsedAt) ?? t("activeSessions.unknownTime"),
                    })}
                  </Text>
                  <Text style={styles.sessionId}>
                    {t("activeSessions.sessionId", { id: session.publicId })}
                  </Text>
                  <Pressable
                    style={styles.revoke}
                    onPress={() => handleRevoke(session)}
                    disabled={busyId === session.id}
                  >
                    {busyId === session.id ? (
                      <ActivityIndicator size="small" color={c.error} />
                    ) : (
                      <Text style={styles.revokeText}>
                        {session.isCurrent
                          ? t("activeSessions.signOutThisDevice")
                          : t("activeSessions.removeSessionCta")}
                      </Text>
                    )}
                  </Pressable>
                </View>
              </Card>
            ))}
          </>
        )}
      </ScrollView>
        )}
      </MorphRefreshScrollSurface>
    </ScreenContainer>
  );
}
