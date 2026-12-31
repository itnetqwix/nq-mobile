# Owner store handoff (Phil)

Agent-completed prep is done. Finish these items in Connect / Play / EAS — secrets stay out of git.

## App Store Connect (build 1.0.0 / 129)

1. Open [App Store Connect → NetQwix](https://appstoreconnect.apple.com/apps/6778370988) → version **1.0.0**.
2. **Select build 129** (EAS `8661613b-0155-48ff-bf0f-b2c3acc26afa`) if not already attached.
3. App Review Information:
   - Paste notes from `docs/store-and-release/app-review-notes.ready.txt` with placeholders filled.
   - **demoAccountName** + **demoAccountPassword** (Enthusiast login).
   - Unlisted **demo video URL** for physical-device flows.
4. Confirm Privacy Policy URL `https://www.netqwix.com/privacy-policy`, age rating, screenshots.
5. **App Privacy** questionnaire: account, contact, identifiers, usage, diagnostics, payments, photos/video/audio, AI processing as applicable (align with published CMS privacy).
6. **Add for Review** → **Submit for Review**.

`eas metadata:push` already updated listing copy, release notes, categories, and age/advisory (chat + UGC). It failed only on missing demo account fields — fill those in Connect (or in `store.config.json` review section locally, then re-push).

## Google Play

1. Place SA JSON at `credentials/play-store-service-account.json` (see `credentials/README.md`).
2. After Android production AAB finishes (version code **25**, build `86827700-05fb-49ca-b8c5-632e5ff3537c` — arm64-only):

   ```bash
   cd nq-mobile
   eas submit -p android --id 86827700-05fb-49ca-b8c5-632e5ff3537c --profile production --non-interactive
   ```

3. Play Console: Data safety, content rating, ads=No, privacy/terms/cancellation/refund URLs, app access (same demo accounts), declare locker plans not sold in-app; lessons = real-world services.
4. Roll out production (completed or staged).

## EAS / Stripe

- Confirm production profile secret `EXPO_PUBLIC_STRIPE_PUBLISHABLE_KEY` is `pk_live_*`.
- ASC agreements / tax / banking current.
- Play merchant profile + Data safety saved.
- Legal skim of published CMS privacy/terms (`https://www.netqwix.com/privacy-policy`, `/terms`).

## Done on agent side

- CMS legal published (Dec 2026: Stripe, PostHog, OpenAI/Zizzy, UGC).
- Android locker purchases hidden (`canPurchaseLockerPlans` → false).
- `store.config.json` release notes + messagingAndChat / userGeneratedContent.
- iOS binary 129 uploaded via EAS submit; metadata mostly pushed.
- Android production AAB build started on `main` (SDK 58 / runtime 1.0.4).
