# NetQwix

The iOS and Android app. Trainees and coaches book a lesson, pay, join a native video call, chat, and keep clips on the phone. It is the same product as the website, with the camera, push, and the call stack the browser does not have.

Expo Go cannot run a lesson. Video, CallKeep, and the meeting native module need a development build or a store build.

[Why](#why) · [Install](#install) · [What you get](#what-you-get) · [How it works](#how-it-works) · [Rules](#rules) · [Stack](#stack) · [Docs](#documentation)

## Why

The website covers the desk. A lesson is usually a phone: notifications when a coach is ready, a call that stays in the app, Apple and Google sign-in, and a wallet sheet. This repo is that client.

It calls the same API as the web (`nq-backend-main`). Authorization is on the server. A tab the app hides is still rejected if the token's account type cannot call that route.

## Install

```sh
cp .env.example .env
npm install
npm start                 # Metro for an already-installed dev client
```

`npm start` is `expo start --dev-client`. Scanning the terminal QR with the iPhone Camera app does nothing useful. Open the **NetQwix** icon, not Expo Go.

### First install on a phone or simulator

```sh
npx expo prebuild         # first time only
npm run ios               # simulator or, with a cable, a device
npm run android
```

USB if the phone cannot see Metro on Wi-Fi. After that, `npm start` is enough: the installed app fetches the dev server, or you paste the URL from `npm run print:expo-url`.

| Command | Use when |
|---|---|
| `npm start` | Dev client is already installed. Native lessons work. |
| `npm run start:go` | Expo Go only. No live video lesson. |
| `npm run start:tunnel` | Phone and laptop are not on the same network. |
| `npm run ios` / `npm run android` | Build, install, and launch. |

| Variable | What it is |
|---|---|
| `EXPO_PUBLIC_API_BASE_URL` | API origin. Production default in the app is `https://api-netqwix.com`. Set staging or `http://<lan-ip>:8000` in `.env`. No `/api` suffix unless the gateway uses one. |
| `EXPO_PUBLIC_WEB_ORIGIN` | Website origin for links that open in the browser. |
| `EXPO_PUBLIC_STRIPE_PUBLISHABLE_KEY` | Stripe publishable key for PaymentSheet. |
| `EXPO_PUBLIC_GOOGLE_*_CLIENT_ID` | Google sign-in. Web, iOS, and Android client IDs are separate. |
| `EXPO_PUBLIC_ICE_CONFIG_URL` | Optional ICE config for calls. |

Only `EXPO_PUBLIC_*` is visible in app code. Expo inlines those at build time. Restart Metro after an edit. A network error on sign-in is almost always this file plus a Metro process that started before the edit.

### Checks

```sh
npm run typecheck
npm run lint
npm run test:app
```

Maestro flows live in `e2e/maestro`. `npm run test:e2e:validate` checks the YAML. `npm run test:e2e` runs them on a booted simulator or device. Store submission preflight is `npm run store:preflight`.

## What you get

### The same two roles as the web

A trainee discovers coaches, books a scheduled lesson or an instant one, pays, joins the call, chats, uploads a clip, and manages a storage plan.

A coach keeps a schedule, accepts an instant lesson, sees students, earnings, insights, and verification.

Sign-in is email, Google, and Apple. The session is an access JWT plus a rotating refresh token in secure storage. Cold start reads that store, then `GET /user/me`.

### A call that is not a web page

Lessons use LiveKit and `react-native-webrtc` inside `src/features/calling`, plus CallKeep so an incoming lesson can ring like a phone call. Recording consent, screen-capture notice, and early end of a session are in that feature and in `src/features/sessions`.

| How you run the app | Video lessons |
|---|---|
| Expo Go (`npm run start:go`) | Not supported |
| Development build (`npm run ios`, EAS development profile) | Full native UI |
| TestFlight, Play internal, store build | Full native UI |

### Everything around the lesson

Chats (including archived threads), friends, tips, practice plans, points, referrals, promo codes, wallet and auto top-up, notifications, two-factor, blocked users, and an in-app assistant (Zizzy) that asks for consent before it runs. Share-intent can open a clip the system share sheet handed the app.

Push, biometrics, and the splash are Expo modules. The logo matches the web login assets under `assets/`.

### Store builds

EAS profiles in `package.json`: `build:ios`, `build:android`, `build:testflight`, `deploy:testflight`, `ota:production`, and the matching submit scripts. OTA (`eas update`) ships JavaScript. It does not ship a new native module. A change to WebRTC, LiveKit, or `modules/netqwix-meeting-native` needs a new binary.

## How it works

```mermaid
flowchart LR
  subgraph App["This repo"]
    UI[Screens] --> Q[TanStack Query]
    UI --> Redux
    Q --> AX[apiClient]
  end
  API["nq-backend-main"]
  AX -->|HTTPS Bearer| API
  UI <-->|Socket.IO| API
  UI -->|LiveKit / WebRTC| LK[LiveKit]
  UI -->|PaymentSheet| ST[Stripe]
```

Entry is `index.ts` → `App.tsx` → `src/app/AppRoot`. `AppRoot` mounts gesture handler, safe area, React Query, auth, and navigation.

| Path | What it is |
|---|---|
| [`src/app/`](src/app) | Providers and the root. |
| [`src/api/`](src/api) | Axios client. Attaches the bearer token, retries one eligible 401 with the refresh token, and surfaces maintenance. |
| [`src/features/`](src/features) | One folder per product area: `auth`, `booking`, `booking-core`, `calling`, `chats`, `dashboard`, `sessions`, `wallet`, `clips`, and the rest. |
| [`src/navigation/`](src/navigation) | Root stack, auth stack, tabs, drawer. |
| [`src/constants/routes.ts`](src/constants/routes.ts) | Path constants aligned with the API mounts. |
| [`modules/netqwix-meeting-native`](modules/netqwix-meeting-native) | Local native module for the meeting. Requires a dev client. |
| [`e2e/maestro`](e2e/maestro) | Device flows. |
| [`docs/`](docs) | Store release, payments, privacy answers, architecture decisions. |

Server data is TanStack Query, persisted to device storage. Session and account type also live in Redux and secure store so navigation can choose a stack before the first query returns.

Login body is `{ "email", "password" }` to `POST /auth/login`. Tokens are read from `result.data.access_token` and `result.data.account_type`, the same shape the website uses.

## Rules

| Rule | Where it is enforced |
|---|---|
| **The API decides** | `src/api/client.ts` sends the token. Role checks on screens are layout. |
| **Dev client for calls** | Expo Go has no WebRTC build of this app. Do not debug a lesson there. |
| **Refresh once** | A 401 retries a single refresh. A second failure ends the session, with the grace window the auth code already documents. |
| **Public env only** | `EXPO_PUBLIC_*` is in the binary. Do not put a secret behind that prefix. |
| **OTA is not a native release** | `eas update` for JS. EAS build when native dependencies change. |
| **Payments follow the store rules** | Digital goods and billing notes are in [docs/store-and-release/STORE_RELEASE.md](docs/store-and-release/STORE_RELEASE.md) and the backend's `docs/compliance-and-legal/STORE_BILLING_COMPLIANCE.md`. |

## Stack

- **Expo SDK 58**, **React Native** 0.88, **React** 19.3, **TypeScript**.
- **React Navigation** 7. **TanStack Query** 5. **Redux Toolkit** and **Zustand**.
- **Stripe React Native** PaymentSheet. **LiveKit** React Native and `react-native-webrtc`. **CallKeep** for the system call UI.
- **Socket.IO** client. **tweetnacl** for chat public keys the API issues.
- **Sentry**, **PostHog**, **i18next**.
- **Jest** for unit tests. **Maestro** for device flows. **EAS** for binaries and OTA.

App display name is NetQwix (`app.json`, version 1.0.0 in the Expo config, package version 1.0.0).

| Environment | API |
|---|---|
| Local override | `EXPO_PUBLIC_API_BASE_URL` in `.env`, then restart Metro |
| Staging | `https://api-netqwix.online` |
| Production | `https://api-netqwix.com` |

## Documentation

- [Application system](docs/architecture-and-design/APPLICATION_SYSTEM_DOCUMENTATION.md) — roles and cross-repo flows. Some repo names in that file predate the current folders (`nq-backend-main`, `netqwix_frontend_v2`, `nq-admin`).
- [Screen and feature inventory](PROJECT_DOCUMENTATION.md)
- [Critical flows](docs/qa-and-testing/CRITICAL_FLOWS_E2E.md) and [Maestro paths](docs/qa-and-testing/MAESTRO_CRITICAL_PATHS.md)
- [Payment guide](docs/architecture-and-design/PAYMENT_FLOW_SIMPLE_GUIDE.md)
- [Store release](docs/store-and-release/STORE_RELEASE.md) and [app review](docs/store-and-release/APP_STORE_REVIEW.md)
- [Privacy answers](docs/store-and-release/APP_PRIVACY_ANSWERS.md)
- [Trainer verification](docs/architecture-and-design/TRAINER_VERIFICATION.md)
- [Push prefs parity](docs/architecture-and-design/PUSH_PREFS_PARITY.md)
- [Decisions](docs/decisions.md)
- Maestro notes: [e2e/maestro/README.md](e2e/maestro/README.md)

Web README is in `netqwix_frontend_v2`. API README is in `nq-backend-main`. Admin README is in `nq-admin`.

## Licence

Private. Not licensed for reuse.
