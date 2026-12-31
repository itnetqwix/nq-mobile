# NetQwix — TestFlight (iOS) & Google Play internal testing

Package IDs (do not change after first store upload):

| Platform | ID |
|----------|-----|
| iOS | `com.netqwix.nqmobile` |
| Android | `com.netqwix.app` |

---

## Part A — TestFlight (iOS)

> **TestFlight builds use the PRODUCTION backend** (`https://api-netqwix.com`, live Stripe keys from the EAS production environment, `data.netqwix.com` media). Production accounts work. See `docs/decisions.md` (2026-11-27).

### A1. Apple / App Store Connect (one-time)

1. [Apple Developer](https://developer.apple.com/account) — membership active.
2. [App Store Connect](https://appstoreconnect.apple.com/) → **Apps** → **+** → **New App**.
   - Platform: iOS  
   - Name: **NetQwix**  
   - Bundle ID: **com.netqwix.nqmobile** (register in Developer → Identifiers if missing)  
   - SKU: e.g. `netqwix-mobile-ios`
3. Copy **Apple ID** (numeric App Store Connect app id) from **App Information** → put in `eas.json` → `submit.production.ios.ascAppId`.
4. Copy **Team ID** from Developer account → `submit.production.ios.appleTeamId`.
5. **App Privacy** questionnaire in App Store Connect (data collected: account, email, video/audio, payments, etc.).
6. **TestFlight** tab — no extra setup before first build.

### A2. Build & upload (from repo)

**Recommended (free, no EAS cloud build quota):** build on a Mac with **full Xcode 27+**, upload with **EAS Submit** (submit stays on the free tier; credentials match cloud builds).

Apple **ITMS-90725**: from April 2027, App Store Connect requires the **iOS 27 SDK** (Xcode 27+). Local builds use this Mac’s Xcode — Xcode 26.x produces the warning email. Cloud builds use `eas.json` `ios.image: "sdk-58"` (Xcode 27.1).

One-time on that Mac:

1. Install **Xcode 27+** from the Mac App Store (not Command Line Tools only; not Xcode 26).
2. Open Xcode once (license + components).
3. `sudo xcode-select -s /Applications/Xcode.app/Contents/Developer`
4. **Xcode → Settings → Components** (or **Platforms**) — install the **iOS** platform version Xcode asks for (e.g. **iOS 27**). Without this, local archive fails with “iOS X is not installed”.
5. `brew install fastlane` (required for `eas build --local`).
6. `npm install -g eas-cli` and `eas login` (Expo org **netqwix**).

If this Mac is still on Xcode 26, use cloud instead: `npm run deploy:testflight` (or `build:testflight` then submit).

Release command (runs preflight, typecheck, lint, patches, local build, submit):

```bash
cd /Users/kumarsatyam/Desktop/netqwix/nq-mobile
npm run deploy:testflight:local
```

Preflight only:

```bash
npm run store:preflight
npm run store:preflight:ios-local
```

Build IPA locally without submit:

```bash
npm run build:testflight:local
npm run submit:testflight   # after a successful local build (--latest)
```

**Rules (avoid broken builds and wasted quota):**

| Do | Don't |
|----|--------|
| Commit intended changes; keep `patches/` in git | Run a release with a dirty tree (override only with `ALLOW_DIRTY_TREE=1`) |
| Fix compile/patch errors locally, then one deploy | Retry `deploy:testflight` repeatedly on the same failure |
| Use **OTA** (`npm run ota:testflight`) for JS-only fixes on an existing TestFlight binary | Expect OTA to replace native changes (patches, new native modules) |
| Use cloud `deploy:testflight` only when under the [monthly free iOS build limit](https://expo.dev/accounts/netqwix/settings/billing) | Assume failed or errored **cloud** builds are free — they still count |

EAS still **auto-increments** the iOS build number (`eas.json` → `appVersionSource: remote`, `autoIncrement: true`) for local builds the same as cloud.

---

**Alternative — EAS cloud build** (uses monthly free iOS build quota; queues can be slow on free tier):

```bash
npm install -g eas-cli   # if needed
eas login                # Expo account: netqwix org
npm run deploy:testflight
```

Or build then submit separately:

```bash
npm run build:testflight
npm run submit:testflight
```

First submit: EAS asks for Apple credentials or uses API key on EAS servers (see `credentials/README.md`).

### A3. Invite testers

1. App Store Connect → your app → **TestFlight**.
2. Wait for build status **Ready to Submit** / processing (~5–30 min).
3. **Internal testing** → add users with App Store Connect roles, or **External testing** → add emails + short beta review (first time).
4. Testers install **TestFlight** app → accept invite → install NetQwix.

---

## Part B — Google Play internal testing

### B1. Play Console (one-time)

1. [Play Console](https://play.google.com/console) → **Create app** → package **com.netqwix.app**.
2. Complete **Dashboard** tasks:
   - Privacy policy URL: `https://www.netqwix.com/privacy-policy`
   - Terms URL: `https://www.netqwix.com/terms`
   - Cancellation policy URL: `https://www.netqwix.com/cancellation-policy`
   - Refund policy URL: `https://www.netqwix.com/refund-policy`
   - App access (test login if required)
   - Ads: No
   - Content rating (IARC questionnaire)
   - Target audience
   - Data safety form
   - Store listing: icon 512×512, feature graphic 1024×500, ≥2 screenshots
3. **Setup → API access** → service account → download JSON →  
   `credentials/play-store-service-account.json`

### B2. Build & upload

```bash
eas build --platform android --profile production
eas submit --platform android --profile production --latest
```

Or:

```bash
npm run deploy:play-internal
```

Upload goes to the **production** track (`eas.json` → `submit.production.android.track`). Use Play Console staged rollout if you need a soft launch; for internal-only testing temporarily set `"track": "internal"` in `eas.json` before submit.

### B3. Add testers

1. **Testing → Internal testing** → create email list.
2. Share **opt-in link** with testers (Gmail accounts).
3. They install from Play Store after accepting.

### B4. Google Sign-In on release builds

After first Android build:

```bash
eas credentials -p android
```

Copy **SHA-1** of the upload keystore → [Google Cloud Console](https://console.cloud.google.com/) → OAuth Android client for `com.netqwix.app` → add SHA-1.

---

## Quick command reference

| Goal | Command |
|------|---------|
| **iOS TestFlight (free, local Mac)** | `npm run deploy:testflight:local` |
| iOS local IPA only | `npm run build:testflight:local` |
| Local iOS preflight | `npm run store:preflight:ios-local` |
| iOS TestFlight cloud build | `npm run build:testflight` |
| Submit latest iOS to TestFlight | `npm run submit:testflight` |
| iOS cloud build + submit | `npm run deploy:testflight` |
| JS-only update on testflight channel | `npm run ota:testflight` |
| Android Play AAB | `npm run build:play-internal` |
| Submit latest AAB to internal track | `npm run submit:play-internal` |
| Android build + submit | `npm run deploy:play-internal` |
| Checklist before building | `npm run store:preflight` |

---

## Versioning

`eas.json` uses `"appVersionSource": "remote"` and production `"autoIncrement": true`.

- User-visible version: `app.json` → `expo.version` (e.g. `1.0.0`)
- iOS build number / Android versionCode: incremented automatically on each production build

Bump `expo.version` in `app.json` when you ship a new marketing version (1.0.1, 1.1.0, …).

---

## Part B5 — Play Console Data safety & store listing (production)

Align declarations with the published Privacy Policy (`https://www.netqwix.com/privacy-policy`):

| Category | Collected | Shared | Notes |
|----------|-----------|--------|-------|
| Name, email, phone | Yes | Yes (Stripe, support) | Account |
| User IDs | Yes | Yes (analytics, Sentry, Stripe) | Account id |
| Photos / videos | Yes | No (CDN host only) | Locker clips, lesson media |
| Audio | Yes | Optional AI (OpenAI) after consent | Lessons + Zizzy voice |
| Messages | Yes | No | Chat |
| Payment info | Yes (tokenized) | Stripe | No full PAN stored by NetQwix |
| App interactions / diagnostics | Yes | PostHog, Sentry | Crash/replay masked |
| Approximate location | Optional / IP | No ads | Infra only |

Ads: **No**. Digital goods: locker plans **not sold in the Play app** (usage-only Storage). Lesson payments = real-world coaching services via Stripe.

Also complete: content rating, target audience, app access (demo Enthusiast + Expert logins), screenshots, feature graphic, privacy/terms URLs above.

## Part C — App Store review (production release)

TestFlight and **App Store Review** use the same iOS bundle (`com.netqwix.nqmobile`) and production API in `eas.json`.

If Apple rejects with **Guideline 2.1 — Information Needed**, you usually **do not need a new binary** — add demo logins, notes, and a physical-device screen recording, then resubmit the same build.

| Step | Command / doc |
|------|----------------|
| Compliance preflight | `npm run store:preflight:app-review` |
| Full resubmission runbook | `docs/store-and-release/APP_STORE_REVIEW.md` |
| Notes to paste in Connect | `docs/store-and-release/app-review-notes.template.txt` |
| Submit IPA to ASC (new build) | `npm run submit:ios` (after `npm run build:ios` or local deploy) |

Promote a TestFlight build to the App Store version in App Store Connect, or upload via EAS Submit with `ascAppId` **6778370988** (see `eas.json`).
