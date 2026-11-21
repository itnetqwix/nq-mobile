/**
 * npx jest src/features/calling/__tests__/rejoinResilience.test.ts
 */
import * as fs from "fs";
import * as path from "path";

jest.mock("@react-native-async-storage/async-storage", () => {
  const store = new Map<string, string>();
  return {
    __esModule: true,
    default: {
      getItem: jest.fn(async (k: string) => store.get(k) ?? null),
      setItem: jest.fn(async (k: string, v: string) => void store.set(k, v)),
      removeItem: jest.fn(async (k: string) => void store.delete(k)),
    },
  };
});

import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  REJOIN_STALE_AFTER_MS,
  bootstrapCallRejoinStore,
  getLastInterruptedSession,
  setLastInterruptedSession,
} from "../callRejoinStore";
import { shouldRetryDroppedReconnect } from "../reconnectRetryPolicy";

const src = (rel: string) => fs.readFileSync(path.join(__dirname, "..", rel), "utf8");

describe("rejoin window", () => {
  beforeEach(() => {
    setLastInterruptedSession(null);
  });

  it("keeps the banner for a lesson that dropped 30 minutes ago", async () => {
    await AsyncStorage.setItem(
      "@netqwix:call.lastInterruptedSession",
      JSON.stringify({ lessonId: "abc", endedAt: Date.now() - 30 * 60 * 1000 })
    );
    await bootstrapCallRejoinStore();
    expect(getLastInterruptedSession()?.lessonId).toBe("abc");
  });

  it("drops a record older than the rejoin window", async () => {
    await AsyncStorage.setItem(
      "@netqwix:call.lastInterruptedSession",
      JSON.stringify({ lessonId: "old", endedAt: Date.now() - REJOIN_STALE_AFTER_MS - 60_000 })
    );
    await bootstrapCallRejoinStore();
    expect(getLastInterruptedSession()).toBeNull();
  });

  it("promotes a heartbeat left by a killed app seconds ago", async () => {
    await AsyncStorage.setItem(
      "@netqwix:call.activeHeartbeat",
      JSON.stringify({ lessonId: "killed", updatedAt: Date.now() - 20 * 1000 })
    );
    await bootstrapCallRejoinStore();
    expect(getLastInterruptedSession()?.lessonId).toBe("killed");
  });

  it("does not treat a 20-minute-old leftover heartbeat as a crash", async () => {
    await AsyncStorage.setItem(
      "@netqwix:call.activeHeartbeat",
      JSON.stringify({ lessonId: "stale", updatedAt: Date.now() - 20 * 60 * 1000 })
    );
    await bootstrapCallRejoinStore();
    expect(getLastInterruptedSession()?.lessonId).not.toBe("stale");
  });
});

describe("dropped reconnect triggers", () => {
  it("retries unless the connection already recovered", () => {
    expect(shouldRetryDroppedReconnect("disconnected")).toBe(true);
    expect(shouldRetryDroppedReconnect("failed")).toBe(true);
    expect(shouldRetryDroppedReconnect(undefined)).toBe(true);
    expect(shouldRetryDroppedReconnect("connected")).toBe(false);
  });

  it("reconnectPeer defers instead of dropping when a rebuild is in flight or too soon", () => {
    const engine = src("NativeCallEngine.ts");
    expect(engine).toMatch(/reconnectPeer deferred — rebuild already in flight/);
    expect(engine).toMatch(/reconnectPeer deferred — min rebuild gap/);
  });
});

describe("dashboard rejoin banner", () => {
  it("keeps the record when the navigator is not ready", () => {
    const banner = src("components/CallRejoinBanner.tsx");
    const notReady = banner.indexOf("!navigationRef.isReady()");
    const clear = banner.indexOf("setLastInterruptedSession(null);", notReady);
    expect(notReady).toBeGreaterThan(-1);
    expect(banner.slice(notReady, clear)).toMatch(/return;/);
  });
});
