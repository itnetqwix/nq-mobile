import React, { useCallback, useEffect, useState } from "react";
import { Modal, StyleSheet, View } from "react-native";
import { probeNow } from "../../../lib/networkStatusStore";
import { SystemStateLayout } from "../components/SystemStateLayout";
import { useNetworkStatus } from "../hooks/useNetworkStatus";
import { useSystemState } from "./SystemStateContext";

type Props = {
  children: React.ReactNode;
};

/** Full-page offline only after sustained disconnect (banner covers blips). */
const SUSTAINED_OFFLINE_MS = 10_000;

/**
 * Global overlays: offline + maintenance. Session expired uses navigation
 * to SystemState screen instead of blocking the whole app.
 */
export function SystemGateProvider({ children }: Props) {
  const { offline, lastOfflineAt } = useNetworkStatus();
  const { maintenanceMode } = useSystemState();
  const [retryKey, setRetryKey] = useState(0);
  const [retryBusy, setRetryBusy] = useState(false);
  const [sustainedOffline, setSustainedOffline] = useState(false);

  useEffect(() => {
    if (!offline) {
      setSustainedOffline(false);
      setRetryBusy(false);
      return;
    }
    const startedAt = lastOfflineAt ?? Date.now();
    const remaining = Math.max(0, SUSTAINED_OFFLINE_MS - (Date.now() - startedAt));
    if (remaining === 0) {
      setSustainedOffline(true);
      return;
    }
    const id = setTimeout(() => setSustainedOffline(true), remaining);
    return () => clearTimeout(id);
  }, [offline, lastOfflineAt]);

  const onRetry = useCallback(async () => {
    setRetryBusy(true);
    try {
      const ok = await probeNow();
      if (ok) {
        setRetryKey((k) => k + 1);
      }
    } finally {
      setRetryBusy(false);
    }
  }, []);

  const showOffline = offline && sustainedOffline;
  const showMaintenance = maintenanceMode && !showOffline;

  return (
    <>
      <View style={styles.flex} key={retryKey}>
        {children}
      </View>
      <Modal
        visible={showOffline}
        animationType="fade"
        presentationStyle="fullScreen"
        onRequestClose={() => {
          void onRetry();
        }}
      >
        <SystemStateLayout
          stateId="offline"
          showBrand
          busy={retryBusy}
          actionContext={{ onRetry }}
        />
      </Modal>
      <Modal
        visible={showMaintenance}
        animationType="fade"
        presentationStyle="fullScreen"
      >
        <SystemStateLayout stateId="maintenance" showBrand />
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
});
