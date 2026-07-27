# Mobile React Query persist (NET-36)

## What persists (MMKV / AsyncStorage)

Only **session list** queries under `queryKeys.sessions` (e.g. upcoming / completed tabs).

**Never persisted:**
- `sessions.detail`, `join-readiness`, `handoff`, `sessionLookup`
- All `wallet.*` (balance, ledger, payment methods)
- Chat, notifications, friends

## Freshness

- Wallet balance: `staleTime: 0` + `refetchOnReconnect: true`
- Socket events invalidate wallet/sessions via `SocketQueryInvalidationBridge`

## Offline booking/pay

If offline, booking/pay UI should show a clear error — do not fake success from cached quotes.
