/**
 * Design System showcase — `__DEV__`-only screen used to verify the look &
 * feel of every primitive in `components/ui` against the active theme tokens.
 * Intentionally NOT wired into navMatrix; deep-link via `navigation.navigate`
 * from a dev menu / Settings shake gesture.
 */

import React, { useState } from "react";
import { ScrollView, StyleSheet, Switch, Text, View } from "react-native";
import {
  Avatar,
  Banner,
  Button,
  Card,
  Chip,
  ChipRow,
  Divider,
  EmptyState,
  FormField,
  Header,
  ListRow,
  Pill,
  Rail,
  ScreenContainer,
  SectionHeader,
  Sheet,
  Skeleton,
  SkeletonCard,
  SkeletonRow,
  SkeletonText,
  Stack,
  StickyCtaBar,
  AppText,
} from "../../components/ui";
import {
  radii,
  space,
  themedShadow,
  typography,
  useTheme,
  useThemeColors,
  useThemedStyles,
  type AppColors,
} from "../../theme";

const COLOR_SWATCH_KEYS = [
  "brand",
  "brandAccent",
  "success",
  "warning",
  "danger",
  "info",
  "neutral100",
  "neutral500",
  "neutral900",
] as const satisfies readonly (keyof AppColors)[];

export function DesignSystemScreen() {
  const [sheetOpen, setSheetOpen] = useState(false);
  const [text, setText] = useState("");
  const [toggled, setToggled] = useState(false);
  const [chipId, setChipId] = useState<string | null>("tennis");
  const c = useThemeColors();
  const { mode, scheme } = useTheme();
  const styles = useDesignSystemStyles();
  const isDark = scheme === "dark";

  if (!__DEV__) {
    return (
      <ScreenContainer>
        <Text style={[typography.bodyMd, { color: c.text }]}>
          Showcase only available in dev builds.
        </Text>
      </ScreenContainer>
    );
  }

  const themeNote =
    mode === "system"
      ? `Tokens & primitives · ${scheme} (system)`
      : `Tokens & primitives · ${scheme} mode`;

  return (
    <View style={styles.root}>
      <Header title="Design System" subtitle={themeNote} />
      <ScrollView contentContainerStyle={styles.scroll}>
        <SectionHeader label="Typography" />
        <Card>
          <Text style={[typography.displayMd, { color: c.text }]}>Display Md</Text>
          <Text style={[typography.titleLg, { color: c.text }]}>Title Lg</Text>
          <Text style={[typography.titleMd, { color: c.text }]}>Title Md</Text>
          <Text style={[typography.titleSm, { color: c.text }]}>Title Sm</Text>
          <Text style={[typography.subtitle, { color: c.text }]}>Subtitle</Text>
          <Text style={[typography.bodyLg, { color: c.text }]}>Body Lg</Text>
          <Text style={[typography.bodyMd, { color: c.text }]}>Body Md</Text>
          <Text style={[typography.bodySm, { color: c.textMuted }]}>Body Sm</Text>
          <Text style={[typography.label, { color: c.text }]}>Label</Text>
          <Text style={[typography.overline, { color: c.textMuted }]}>OVERLINE</Text>
          <Text style={[typography.caption, { color: c.textMuted }]}>caption</Text>
        </Card>

        <SectionHeader label="Colors" />
        <Card>
          <Stack direction="row" gap="sm" wrap>
            {COLOR_SWATCH_KEYS.map((key) => (
              <View key={key} style={styles.swatchWrap}>
                <View style={[styles.swatch, { backgroundColor: c[key] }]} />
                <Text style={[typography.caption, { color: c.textMuted }]}>{key}</Text>
              </View>
            ))}
          </Stack>
        </Card>

        <SectionHeader label="Shadows" />
        <Stack direction="row" gap="md" wrap>
          {(["sm", "md", "lg", "xl"] as const).map((tier) => (
            <View
              key={tier}
              style={[styles.shadowBlock, themedShadow(tier, isDark), { borderRadius: radii.md }]}
            >
              <Text style={[typography.label, { color: c.text }]}>shadow.{tier}</Text>
            </View>
          ))}
        </Stack>

        <SectionHeader label="Buttons" />
        <Card>
          <Stack gap="sm">
            <Button label="Primary" onPress={() => undefined} />
            <Button label="Secondary" variant="secondary" onPress={() => undefined} />
            <Button label="Ghost" variant="ghost" onPress={() => undefined} />
            <Button label="Danger" variant="danger" onPress={() => undefined} />
            <Button label="Loading" loading onPress={() => undefined} />
            <Button label="With icons" leftIcon="add" rightIcon="arrow-forward" onPress={() => undefined} />
            <Stack direction="row" gap="sm">
              <Button label="sm" size="sm" fullWidth={false} onPress={() => undefined} />
              <Button label="md" size="md" fullWidth={false} onPress={() => undefined} />
              <Button label="lg" size="lg" fullWidth={false} onPress={() => undefined} />
            </Stack>
          </Stack>
        </Card>

        <SectionHeader label="Cards" />
        <Stack gap="sm">
          <Card variant="flat">
            <Text style={[typography.subtitle, { color: c.text }]}>Flat card</Text>
            <Text style={[typography.bodySm, { color: c.textMuted }]}>No shadow, no border.</Text>
          </Card>
          <Card variant="raised">
            <Text style={[typography.subtitle, { color: c.text }]}>Raised card</Text>
            <Text style={[typography.bodySm, { color: c.textMuted }]}>Default elevation.</Text>
          </Card>
          <Card variant="outlined">
            <Text style={[typography.subtitle, { color: c.text }]}>Outlined card</Text>
            <Text style={[typography.bodySm, { color: c.textMuted }]}>
              Border only — great for forms.
            </Text>
          </Card>
        </Stack>

        <SectionHeader label="List Rows" />
        <Card padding={0}>
          <ListRow
            icon="person-circle"
            title="Profile"
            subtitle="Update name, photo and bio"
            onPress={() => undefined}
          />
          <Divider inset={16} />
          <ListRow
            icon="notifications"
            title="Notifications"
            rightAdornment={<Switch value={toggled} onValueChange={setToggled} />}
          />
          <Divider inset={16} />
          <ListRow
            icon="trash"
            title="Delete account"
            destructive
            onPress={() => undefined}
          />
        </Card>

        <SectionHeader label="Pills" />
        <Stack direction="row" gap="sm" wrap>
          <Pill label="Neutral" />
          <Pill label="Info" tone="info" icon="information-circle" />
          <Pill label="Success" tone="success" icon="checkmark-circle" />
          <Pill label="Warning" tone="warning" icon="warning" />
          <Pill label="Danger" tone="danger" icon="alert-circle" />
          <Pill label="Brand" tone="brand" icon="star" />
        </Stack>

        <SectionHeader label="Banners" />
        <Stack gap="sm">
          <Banner tone="info" title="Heads up" description="Informational message." />
          <Banner
            tone="success"
            title="All set"
            description="Your changes were saved."
            onDismiss={() => undefined}
          />
          <Banner tone="warning" title="Almost there" description="One more step." />
          <Banner
            tone="danger"
            title="Something went wrong"
            description="Try again in a moment."
            action={{ label: "Retry", onPress: () => undefined }}
          />
        </Stack>

        <SectionHeader label="Avatars" />
        <Stack direction="row" gap="sm" align="center">
          <Avatar size="xs" name="Sam Wilson" />
          <Avatar size="sm" name="Sam Wilson" />
          <Avatar size="md" name="Sam Wilson" />
          <Avatar size="lg" name="Sam Wilson" />
          <Avatar size="xl" name="Sam Wilson" />
        </Stack>

        <SectionHeader label="Form Field" />
        <Card>
          <FormField label="Email" placeholder="you@example.com" value={text} onChangeText={setText} required />
          <View style={{ height: 12 }} />
          <FormField label="With error" placeholder="Try focusing" error="Required field" />
        </Card>

        <SectionHeader label="Skeletons" />
        <Card>
          <Skeleton height={20} />
          <View style={{ height: 8 }} />
          <Skeleton height={14} width="60%" />
          <View style={{ height: 8 }} />
          <Skeleton height={14} width="80%" />
        </Card>

        <SectionHeader label="Skeleton blocks" />
        <Card>
          <SkeletonRow />
          <View style={{ height: 12 }} />
          <SkeletonText lines={3} />
        </Card>

        <SectionHeader label="Chips" />
        <ChipRow
          items={[
            { id: "tennis", label: "Tennis", icon: "tennisball-outline" },
            { id: "golf", label: "Golf", count: 12 },
            { id: "boxing", label: "Boxing" },
          ]}
          selectedId={chipId}
          onSelect={setChipId}
        />
        <Chip label="Disabled" disabled />

        <Rail
          title="Top trainers"
          onSeeAll={() => undefined}
          data={[1, 2, 3]}
          keyExtractor={(n) => String(n)}
          renderItem={({ item }) => (
            <Card style={{ width: 200 }}>
              <AppText variant="subtitle">Trainer {item}</AppText>
            </Card>
          )}
        />
        <Rail
          title="Loading rail"
          data={[]}
          loading
          keyExtractor={(n) => String(n)}
          renderItem={() => <View />}
          renderSkeleton={() => <SkeletonCard width={160} mediaHeight={90} />}
        />

        <SectionHeader label="Sticky CTA bar" />
        <StickyCtaBar
          summaryLabel="Total"
          summaryValue="$45.00"
          primaryLabel="Book now"
          onPrimaryPress={() => undefined}
          safeAreaBottom={false}
        />

        <SectionHeader label="Empty State" />
        <Card padding={0}>
          <EmptyState
            icon="albums-outline"
            title="No videos yet"
            description="Upload your first video to get started."
            actionLabel="Upload"
            onAction={() => undefined}
          />
        </Card>

        <SectionHeader label="Sheet" />
        <Card>
          <Button label="Open sheet" onPress={() => setSheetOpen(true)} />
        </Card>

        <View style={{ height: space.xxl }} />
      </ScrollView>

      <Sheet
        visible={sheetOpen}
        onClose={() => setSheetOpen(false)}
        title="Bottom sheet"
        description="Used for forms, pickers and detail views."
        showClose
        footer={<Button label="Confirm" onPress={() => setSheetOpen(false)} />}
      >
        <Stack gap="sm">
          <Banner tone="info" title="This is inside a sheet" />
          <Button label="Close" variant="secondary" onPress={() => setSheetOpen(false)} />
        </Stack>
      </Sheet>
    </View>
  );
}

function useDesignSystemStyles() {
  return useThemedStyles((palette) =>
    StyleSheet.create({
      root: { flex: 1, backgroundColor: palette.background },
      scroll: {
        padding: space.md,
        gap: space.xs,
      },
      swatchWrap: { alignItems: "center", marginBottom: space.xs, width: 80 },
      swatch: {
        width: 60,
        height: 40,
        borderRadius: radii.sm,
        marginBottom: 4,
        borderWidth: StyleSheet.hairlineWidth,
        borderColor: palette.border,
      },
      shadowBlock: {
        width: 110,
        height: 70,
        backgroundColor: palette.surfaceElevated,
        alignItems: "center",
        justifyContent: "center",
      },
    })
  );
}
