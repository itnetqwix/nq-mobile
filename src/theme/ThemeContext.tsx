/**
 * Theme mode context — wraps the app and exposes a stable `mode` plus a setter
 * so Settings can flip between "light", "dark", and "system". The active
 * `colors` palette is derived from the resolved scheme.
 *
 * Persistence is best-effort via `AsyncStorage`; the in-memory state is the
 * source of truth.
 */

import * as SecureStore from "expo-secure-store";
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { Appearance, useColorScheme } from "react-native";
import { type AppColors, colorsDark, colorsLight } from "./colors";

/** RN 0.83+ Android rejects `null`; use `unspecified` to follow the OS theme. */
function appearanceSchemeForMode(mode: ThemeMode): "light" | "dark" | "unspecified" {
  if (mode === "system") return "unspecified";
  return mode;
}

function applyAppearanceMode(mode: ThemeMode): void {
  Appearance.setColorScheme(appearanceSchemeForMode(mode));
}

function resolveColors(scheme: "light" | "dark" | null | undefined): AppColors {
  return scheme === "dark" ? colorsDark : colorsLight;
}

export type ThemeMode = "system" | "light" | "dark";

type ThemeContextValue = {
  mode: ThemeMode;
  setMode: (next: ThemeMode) => void;
  /** Resolved (light/dark) — what the UI should actually use. */
  scheme: "light" | "dark";
  colors: AppColors;
};

const ThemeContext = createContext<ThemeContextValue | null>(null);
/** `expo-secure-store` only allows `[A-Za-z0-9._-]`. */
const STORAGE_KEY = "nq.theme-mode";

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const system = useColorScheme();
  const [mode, setModeState] = useState<ThemeMode>("system");
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const raw = await SecureStore.getItemAsync(STORAGE_KEY);
        if (!cancelled && raw && (raw === "light" || raw === "dark" || raw === "system")) {
          setModeState(raw as ThemeMode);
        }
      } catch {
        /* non-blocking */
      } finally {
        if (!cancelled) setHydrated(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const setMode = useCallback((next: ThemeMode) => {
    setModeState(next);
    SecureStore.setItemAsync(STORAGE_KEY, next).catch(() => undefined);
    applyAppearanceMode(next);
  }, []);

  const scheme: "light" | "dark" =
    mode === "system" ? (system === "dark" ? "dark" : "light") : mode;

  useEffect(() => {
    applyAppearanceMode(mode);
  }, [mode]);

  const value = useMemo<ThemeContextValue>(
    () => ({ mode, setMode, scheme, colors: resolveColors(scheme) }),
    [mode, scheme]
  );

  void hydrated;

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    return {
      mode: "system",
      setMode: () => undefined,
      scheme: "light",
      colors: resolveColors("light"),
    };
  }
  return ctx;
}

/** Forces the light palette for a subtree (white in-call modal cards over the dark stage). */
export function LightThemeScope({ children }: { children: React.ReactNode }) {
  const parent = useTheme();
  const value = useMemo<ThemeContextValue>(
    () => ({ ...parent, scheme: "light", colors: colorsLight }),
    [parent]
  );
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

/** Prefer this over the legacy hook in `index.ts` — respects ThemeProvider mode. */
export function useThemeColors(): AppColors {
  return useTheme().colors;
}
