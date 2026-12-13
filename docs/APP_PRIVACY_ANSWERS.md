# App Store Connect: App Privacy answers

Source of truth for the App Privacy questionnaire (App Store Connect > App Privacy). Keep in sync with
`expo.ios.privacyManifests` in `app.json` and the privacy policy in
`nq-backend-main/src/modules/cms/cmsLegalDefaults.ts`.

Global answers:

- Do you or your third-party partners collect data from this app? **Yes**
- Tracking (used to track users across other companies' apps and websites): **No for every data type.** No IDFA, no ATT prompt, no ad SDKs, no data broker sharing. `NSPrivacyTracking` is `false`.
- LogRocket was removed from the app entirely (SDK, plugin and code), so it is not listed.
- PostHog mobile session replay is off in production and TestFlight builds (`EXPO_PUBLIC_POSTHOG_REPLAY=0` in `eas.json`). If replay is ever turned back on, update this file, the privacy policy and the review notes first.
- Sentry mobile session replay is off (sample rates 0); Sentry is crash and diagnostics only.
- PostHog is used for product analytics and crash/error tracking only. Replay code remains behind the flag and masks inputs and images if ever enabled (`src/lib/posthogPolicy.ts`).

## Data types

All rows: **Linked to user = Yes**, **Used for tracking = No**.

| ASC category > data type | Collected | Purposes (ASC wording) | Source SDK / feature |
|---|---|---|---|
| Contact Info > Name | Yes | App Functionality | Account signup, Google / Sign in with Apple (name from provider) |
| Contact Info > Email Address | Yes | App Functionality | Account signup, Google / Sign in with Apple, support tickets |
| Contact Info > Phone Number | Yes | App Functionality | Account profile (optional field) |
| User Content > Photos or Videos | Yes | App Functionality | Clips, thumbnails, profile photo, chat attachments, lesson recordings (expo-image-picker, LiveKit recording) |
| User Content > Audio Data | Yes | App Functionality | Live lesson audio, voice messages to the AI assistant (LiveKit, backend, OpenAI when the user opts in) |
| User Content > Other User Content | Yes | App Functionality | Chat messages, reviews, profile text, AI assistant prompts (optional, with consent) |
| User Content > Customer Support | Yes | App Functionality | In-app support tickets and replies |
| Purchases > Purchase History | Yes | App Functionality | Wallet top-ups, bookings, tips (Stripe, our backend) |
| Identifiers > User ID | Yes | App Functionality, Analytics | Account ID (Sentry user, PostHog identify, backend) |
| Identifiers > Device ID | Yes | App Functionality, Analytics | Push token (expo-notifications), PostHog anonymous device id |
| Usage Data > Product Interaction | Yes | Analytics | PostHog screens and events, session replay (masked), own product events (checkout started, lesson joined) |
| Diagnostics > Crash Data | Yes | App Functionality, Analytics | Sentry, PostHog error tracking |
| Diagnostics > Performance Data | Yes | Analytics | Sentry performance traces |
| Diagnostics > Other Diagnostic Data | Yes | Analytics | Sentry / PostHog breadcrumbs, device and OS info |

## Not collected (answer No)

- Financial Info > Payment Info: card details are entered in Stripe PaymentSheet and go to Stripe; the app and our servers never receive card numbers. Apple does not require declaring Payment Info in that case. If you prefer to be conservative, add it as Linked, not tracking, App Functionality (Stripe).
- Location (precise and coarse), Contacts, Health and Fitness, Sensitive Info, Browsing History, Search History, Advertising Data, Other Data Types.
- Identifiers > Advertising identifier (IDFA): not used.

## SDK inventory behind the table

| SDK / service | Data | Notes |
|---|---|---|
| Sentry (`@sentry/react-native`) | Crash, performance, diagnostics, user id | Replay sample rates are 0 on mobile |
| PostHog (`posthog-react-native`) | Product interaction, user id, device id, masked session replay | Replay paused on sensitive screens and live lessons; no email or name sent |
| Stripe PaymentSheet (`@stripe/stripe-react-native`) | Payment info handled by Stripe, purchase records on our side | Stripe is a processor |
| LiveKit / WebRTC | Live audio and video | Not stored unless the user records the lesson |
| expo-notifications | Push token (device id) | |
| Google / Apple sign in | Name, email | Apple may relay a private email |
| OpenAI (via our backend) | Audio, user content | AI assistant, voice notes, chat moderation. Assistant features are optional and consent-based; see the open item below on chat moderation |
| Product events (own backend) | Product interaction | Tied to account id |
| Support tickets (own backend) | Customer support content, email | |
| Clips, photos, chat (Cloudflare R2 / S3) | Photos or videos, other user content | |

## Answer these in App Store Connect

- Age rating: answer the questionnaire so the result is **13+** (not 4+). Answer **Yes** to user-generated content and to messaging/chat, since the app has chat and user-posted clips.
- Declare chat and UGC: the app has report and block, and content moderation (age policy, report flow). Mention these in the review notes.
- Privacy Policy URL: the live `{SITE_URL}/privacy-policy` page, after the updated text is published.
- App Privacy: enter the table above exactly. Mark every row Linked = Yes, Tracking = No.
- Export compliance: `ITSAppUsesNonExemptEncryption` is already `false` in `app.json`.
- Sign in with Apple: offered next to Google, and account deletion is in the app (Account tab, "Pause or delete account").
- Re-check required-reason API codes after the next iOS build with the Xcode Privacy Report (Product > Archive > Generate Privacy Report). `app.json` currently declares UserDefaults CA92.1, FileTimestamp C617.1, SystemBootTime 35F9.1.
