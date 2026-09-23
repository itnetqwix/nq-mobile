/**
 * Online/offline for global gates — mirrors `networkStatusStore`
 * (NetInfo + axios network errors).
 */

import {
  getLastOfflineAt,
  useLastOfflineAt,
  useNetworkOnline,
} from "../../../lib/networkStatusStore";

export function useNetworkStatus() {
  const online = useNetworkOnline();
  const lastOfflineAt = useLastOfflineAt();
  return {
    isConnected: online,
    isInternetReachable: online,
    offline: !online,
    lastOfflineAt: lastOfflineAt ?? getLastOfflineAt(),
  };
}
