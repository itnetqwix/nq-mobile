/**
 * Minimal host-component stand-ins so auth screens can render under the node test environment.
 * Use inside a factory: `jest.mock("react-native", () => require("./support/rn").reactNative())`.
 */
import React from "react";

export function host(name: string) {
  return function Stub(props: Record<string, unknown>) {
    const { children } = props;
    // Render-prop children (refresh surfaces) get an empty argument.
    const content = typeof children === "function" ? (children as (a: object) => unknown)({}) : children;
    return React.createElement(name, props, content as React.ReactNode);
  };
}

export function reactNative(overrides: Record<string, unknown> = {}) {
  return {
    View: host("View"),
    Text: host("Text"),
    TextInput: host("TextInput"),
    Pressable: host("Pressable"),
    ScrollView: host("ScrollView"),
    KeyboardAvoidingView: host("KeyboardAvoidingView"),
    RefreshControl: host("RefreshControl"),
    ActivityIndicator: host("ActivityIndicator"),
    Switch: host("Switch"),
    Image: host("Image"),
    Modal: host("Modal"),
    FlatList: function FlatList(props: {
      data: unknown[];
      renderItem: (info: { item: unknown; index: number }) => React.ReactNode;
    }) {
      return React.createElement(
        React.Fragment,
        null,
        props.data.map((item, index) =>
          React.createElement(React.Fragment, { key: index }, props.renderItem({ item, index }))
        )
      );
    },
    Platform: { OS: "ios", select: (m: Record<string, unknown>) => m.ios ?? m.default },
    StyleSheet: { create: <T,>(s: T) => s, hairlineWidth: 1, absoluteFill: {} },
    Keyboard: { dismiss: jest.fn(), addListener: jest.fn(() => ({ remove: jest.fn() })) },
    Alert: { alert: jest.fn() },
    AppState: { addEventListener: jest.fn(() => ({ remove: jest.fn() })), currentState: "active" },
    ...overrides,
  };
}

/** Every UI primitive as a host element named after itself. */
export function uiKit() {
  const names = [
    "Avatar", "Button", "Card", "FormField", "Icon", "MonthYearDobField",
    "PasswordVisibilityToggle", "ScreenContainer", "SectionHeader", "Skeleton",
    "SkeletonGroup", "Stack", "UsageBar", "MorphRefreshScrollSurface", "Banner", "CloseButton",
  ];
  return Object.fromEntries(names.map((n) => [n, host(n)]));
}

const palette = new Proxy({}, { get: () => "black" });
const scale = new Proxy({}, { get: () => 8 });
const type = new Proxy({}, { get: () => ({}) });

export function theme() {
  return {
    space: scale,
    radii: scale,
    typography: type,
    durations: scale,
    layout: scale,
    elevation: scale,
    ssoBrandColors: palette,
    colorsLight: palette,
    useThemeColors: () => palette,
    useThemedStyles: (f: (p: unknown) => unknown) => f(palette),
  };
}

/** `t` returns the key, so assertions read as translation keys. */
export function i18n() {
  const t = (key: string) => key;
  return { useAppTranslation: () => ({ t }) };
}

export const tick = () => new Promise((r) => setImmediate(r));
