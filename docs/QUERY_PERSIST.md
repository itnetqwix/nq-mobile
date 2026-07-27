# Mobile React Query persist (NET-36)

## What persists (MMKV / AsyncStorage)

Only **session list** queries under `queryKeys.sessions` (e.g. upcoming / completed tabs).

**Never persisted:**
- `sessions.detail`, `join-readiness`, `handoff`, `sessionLookup`
- All `wallet.*` (balance, ledger, payment methods)
- Chat, notifications, pricing

## Freshness

- Wallet balance: `staleTime: 0` + `refetchOnReconnect: true`
- Socket events invalidate wallet/sessions via `SocketQueryInvalidationBridge`

## Offline booking/pay

Gate with `requireOnlineForMoney` / `assertOnlineForMoney` (`lib/network/requireOnlineForMoney.ts`):

- Instant + scheduled book submit
- `WizardStepPayment` wallet / card / mixed / Apple-Google Pay
- Wallet top-up

When offline: clear Alert + payment-step banner; pay CTAs disabled. Never complete a charge from a stale cached quote while offline.

```bash
npx tsx src/lib/network/requireOnlineForMoney.selfcheck.ts
```
