import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { BrandBootScreen } from "../splash/BrandBootScreen";
import { reportActiveLessonJsCrash } from "../../features/calling/reportLiveLessonIncident";
import { captureRenderError } from "../../lib/sentry";
import { capturePostHogException } from "../../lib/posthog";
import { space, typography, useThemedStyles } from "../../theme";

type Props = {
  children: React.ReactNode;
};

type State = {
  error: Error | null;
};

/**
 * Catches render errors so a JS exception does not quit the dev client silently.
 */
export class AppErrorBoundary extends React.Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    reportActiveLessonJsCrash(error);
    captureRenderError(error, info.componentStack);
    capturePostHogException(error, {
      handled: "error_boundary",
      component_stack: info.componentStack?.slice(0, 1500),
    });
    if (__DEV__) {
      const frame =
        info.componentStack
          ?.split("\n")
          .map((s) => s.trim())
          .find((s) => s.startsWith("at ") && !s.includes("react-native")) ?? "";
      const where = frame.replace(/^at\s+/, "").split(" ")[0] ?? "unknown";
      // eslint-disable-next-line no-console
      console.error(
        `[AppErrorBoundary] ${error.name}: ${error.message} @ ${where}`,
        info.componentStack
      );
    }
  }

  private reset = () => {
    this.setState({ error: null });
  };

  render() {
    if (!this.state.error) return this.props.children;

    const message = this.state.error.message || "Something went wrong.";

    return (
      <View style={styles.root}>
        <BrandBootScreen message="We hit a snag" />
        <ErrorRecoveryPanel message={message} onRetry={this.reset} />
      </View>
    );
  }
}

function ErrorRecoveryPanel({
  message,
  onRetry,
}: {
  message: string;
  onRetry: () => void;
}) {
  const panelStyles = useErrorPanelStyles();

  return (
    <View style={panelStyles.panel}>
      <Text style={panelStyles.title}>App failed to load</Text>
      <Text style={panelStyles.body} selectable>
        {message}
      </Text>
      <Pressable onPress={onRetry} style={panelStyles.btn}>
        <Text style={panelStyles.btnLabel}>Try again</Text>
      </Pressable>
    </View>
  );
}

function useErrorPanelStyles() {
  return useThemedStyles((c) =>
    StyleSheet.create({
      panel: {
        position: "absolute",
        left: space.lg,
        right: space.lg,
        bottom: space.xl,
        padding: space.lg,
        borderRadius: 16,
        backgroundColor: "rgba(255,255,255,0.96)",
        gap: space.sm,
      },
      title: { ...typography.titleSm, color: c.headerTitle },
      body: { ...typography.bodySm, color: c.textSecondary, lineHeight: 20 },
      btn: {
        alignSelf: "flex-start",
        marginTop: space.xs,
        paddingHorizontal: space.md,
        paddingVertical: 10,
        borderRadius: 999,
        backgroundColor: c.primary,
      },
      btnLabel: { ...typography.labelStrong, color: c.brandTextOn },
    })
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
});
