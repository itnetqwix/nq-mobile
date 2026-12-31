# nq-mobile decisions

## 2026-12-01 — LiveKit signal connect: retries + connect-before-capture

**Decision:** LiveKit join opens the SFU WebSocket first (with 3 retries, 25s websocket timeout, fresh token each attempt), then captures/publishes local tracks. `registerGlobals` runs at app boot. Signal-timeout errors are prefixed with `LiveKit` so the meeting Retry banner matches. Recovery remounts the engine when status is `failed` (socket rejoin alone cannot open a room that never connected).

**Why:** TestFlight reported `couldn't establish signal connection: room connection has timed out!` while both parties sat in the meeting UI with no media. The Retry CTA only matched `/livekit/i`, so that exact SDK message left users stuck. Capture-before-connect also delayed the signal handshake.

**Ops check if retries still fail:** confirm `LIVEKIT_URL=wss://livekit.netqwix.com` on production API, DNS-only (grey cloud) A record, SG 443/7881/7882/3478/5349 open — see backend `docs/runbooks-and-ops/LIVEKIT_HOST_SETUP.md`.

**Affects:** `LiveKitCallEngine`, `CallContext`, `MeetingInlineBanners`, `index.ts`.

## 2026-12-01 — Expert signup submits complete application for admin review

**Decision:** Mobile Expert signup matches web: collect photo, about, hourly rate, and weekly availability in the wizard; send `application_complete: true` on `POST /auth/signup`; upload photo after session; land in soft-gate with “application under review” copy instead of a mandatory profile-chase hub.

**Affects:** `SignUpScreen`, `SignupExpertProfileStep`, `SignupExpertAvailabilityStep`, soft-gate Locker copy; pairs with backend signup application fields.

## 2026-11-27 — TestFlight builds point at production (not staging)

**Decision:** Revert the 2026-11-21 staging split. The `testflight` EAS profile now uses production API (`https://api-netqwix.com`), web origin `https://netqwix.com`, `EXPO_PUBLIC_APP_ENV=production`, and EAS `"environment": "production"`. `ota:testflight` uses `--environment production`.

**Why:** Testers (and Phil) expect production credentials to work on TestFlight. Staging had a separate user DB, so production passwords failed on build 112.

**Affects:** `eas.json` (`build.testflight`), `package.json` (`ota:testflight`). Existing TestFlight binaries (≤112) stay on staging until a new `deploy:testflight` ships.

## 2026-11-27 — Clear live-focus when putting clips on stage

**Decision:** `handleClipsPicked` calls `meetingLayout.clearFocus()` before `emitSelectClips`, matching web’s “new clip set leaves live overlay.”

**Why:** Leaving `focusedStreamId` set kept LiveKit web-egress (`LessonStageRecorder`) on cameras-only while the expert thought they were in clip stage. Shared server take is used by app and web.

**Affects:** `useMeetingClipSelection.ts`; pairs with backend `ON_VIDEO_SELECT` swap-must-not-wipe-clips.

## 2026-11-25 — Build 109 still crashed: TurboModule abort (not Updates)

**Decision:** Keep Updates disabled. Default-off native MMKV/Nitro. Soften Sentry init (no mobile replay/profiling; try/catch). Skip LogRocket on `EXPO_PUBLIC_APP_ENV=staging` unless `EXPO_PUBLIC_LOGROCKET_ENABLED=1`. Pin `runtimeVersion` `"1.0.4"`. Gate the next TestFlight submit behind a local **Release** `expo run:ios` smoke (embedded bundle, no Metro) — that is the TestFlight simulation.

**Why:** ASC crash for **109** (`AEQMgUyvbEiO…`, comment “109 still crashes”) is `SIGABRT` in `ObjCTurboModule::performVoidMethodInvocation` ~1s after launch — **not** `ErrorRecovery`. Updates disable worked; the remaining abort is a native TurboModule void call (Nitro/MMKV path on hydrate is the prime suspect; Sentry/LogRocket also touch native at launch).

**Affects:** `mmkvHotStorage.ts`, `sentry.ts`, `logrocket.ts`, `app.json` runtime, TestFlight build 110+ after Release smoke passes.

## 2026-11-25 — Native MMKV off unless EXPO_PUBLIC_NATIVE_MMKV=1

**Decision:** `mmkvHotStorage` skips Nitro/`createMMKV` unless `EXPO_PUBLIC_NATIVE_MMKV=1`. Default is AsyncStorage + in-memory cache (already the local fallback).

**Why:** Under dynamic frameworks Nitro can register as a TurboModule but never install JSI. `createMMKV` then raises an ObjC exception outside JS `try/catch`. With Expo Updates still enabled that became TestFlight `ErrorRecovery.crash()`. Build **109** already disables Updates (`EXUpdatesEnabled=false`); this removes the underlying trigger for any later binary that re-enables Updates.

**Affects:** `src/lib/storage/mmkvHotStorage.ts`. No OTA to **109** (Updates off). Next store build picks this up when we choose to ship again.

## 2026-11-25 — Local `expo run:ios` failed: disk full, not app code

**Decision:** Treat “No space left on device” during `[CP] Embed Pods Frameworks` / rsync of `stripe_react_native.framework` as an environment failure. Clear `~/Library/Developer/Xcode/DerivedData/NetQwix-*` (and temp IPA extracts) before retrying. `scripts/ios-local-preflight.sh` now fails early if the data volume has &lt;5GB free.

**Why:** Terminal build exited 1 with rsync write errors while the volume was at 100% / ~133MB free. That blocked verifying the TestFlight launch fix on a device build.

**Affects:** local Mac builds only; `scripts/ios-local-preflight.sh`.

## 2026-11-25 — Hard-disable Expo Updates (TestFlight launch crash)

**Decision:** Set `expo.updates.enabled: false` and pin `runtimeVersion` to `"1.0.3"`. Keep `checkAutomatically: NEVER` and Nitro `forceStaticLinking`. Re-enable Updates only after a clean TestFlight open.

**Why:** ASC crash logs for **103** and **107** are the same fatal path: `ErrorRecovery.crash()` inside `expo-updates` `StartupProcedure` (~2s after launch). Build 103 used stale OTA on shared runtime `1.0.0`. Build 107 (`1.0.2`) still hit `ErrorRecovery.startPipeline(withEncounteredError:)` — Updates stays in the launch path whenever `EXUpdatesEnabled` is true, so any JS/native startup fault becomes an intentional abort after failed remote recovery. Local Metro never runs that controller, which is why “works locally / crashes on TestFlight”. Disabling Updates removes `ErrorRecovery` entirely so the real fault (if any) can surface without a forced crash loop.

**Affects:** `app.json`, `ios/.../Expo.plist`, `src/lib/easUpdate.check.ts`, TestFlight builds 109+.

## 2026-11-25 — Force-static Nitro under dynamic frameworks

**Decision:** Keep `ios.useFrameworks: "dynamic"` (Stripe SPM). Set `expo-build-properties` `ios.forceStaticLinking` to `["NitroModules", "NitroMmkv"]` so CocoaPods links those pods statically.

**Why:** Device build succeeded but runtime threw `Failed to install Nitro: installJSIBindingsWithRuntime: was not called`. With dynamic frameworks the Nitro TurboModule registers while JSI install never runs, so MMKV falls back to AsyncStorage and logs a hard ERROR. Static linking restores `RCTTurboModuleWithJSIBindings` install.

**Affects:** `app.json`, `ios/Podfile.properties.json`, local/EAS iOS rebuilds (pod install required).

## 2026-11-25 — Diagnostic: Updates check NEVER + runtime 1.0.2

**Decision:** Keep pinned `runtimeVersion` (now `"1.0.2"`). Set `updates.checkAutomatically` to `NEVER` for the next TestFlight binary so launch cannot hit Expo Updates `ErrorRecovery` via `newRemoteLoadStatus`. Re-enable `ON_LOAD` only after a clean open is confirmed.

**Why:** Build 103 died in `ErrorRecovery.crash()` on open (stale OTA on shared `1.0.0` runtime). Build 104 shipped with runtime `1.0.1` but Phil still reports open-crash; ASC has no 104 crash log yet. Disabling the on-launch update check isolates embedded-bundle/native faults from Updates recovery.

**Affects:** `app.json` / `Expo.plist` updates check + runtime, TestFlight build 105+.

## 2026-11-25 — Pin runtimeVersion after build 103 launch crash

**Decision:** Replace `runtimeVersion.policy: appVersion` with a fixed string (`"1.0.1"`, then `"1.0.2"`). Keep the emergency `roll-back-to-embedded` on the `testflight` channel for any remaining `1.0.0` clients.

**Why:** Build 103 (`1.0.0`) crash-looped on open via Expo Updates `ErrorRecovery.crash()`. `appVersionSource: remote` left CFBundleShortVersionString at `1.0.0` across the SDK 55→58 + LiveKit native cutover, so a 3-week-old SDK55-era OTA on runtime `1.0.0` still applied. Rollback alone cannot reach devices that die before the update check.

**Affects:** `app.json` `runtimeVersion`, TestFlight iOS builds 104+, OTA channel targeting.

## 2026-11-24 — LiveKit RN 3.x for dynamic frameworks

**Decision:** Bump `@livekit/react-native` to 3.2.0, `@livekit/react-native-webrtc` to 150.2.0, `@livekit/react-native-expo-plugin` to 1.2.0. Keep `ios.useFrameworks: "dynamic"` (Stripe). Set LiveKit expo plugin `addPodSources: true` so CocoaPods can resolve `LiveKitWebRTC (= 150.7871.04)` from `livekit/podspecs` (trunk only has through `150.7871.03`). Duplicate-spec warning is harmless with a single WebRTC consumer. Keep Metro/`tsconfig` alias of `react-native-webrtc` → LiveKit webrtc. Re-issue null-guard patch for webrtc 150.2.0.

**Why:** LiveKit 2.12 iOS headers still `#import <WebRTC/WebRTC.h>`. With dynamic frameworks the module is only `LiveKitWebRTC`, so EAS 100 failed `'WebRTC/WebRTC.h' file not found` in `livekit_react_native`. 3.x imports `LiveKitWebRTC` correctly. EAS 102 then failed Install pods until podspecs source was re-enabled.

**Affects:** `package.json`, lockfile, `app.json`, `patches/@livekit+react-native-webrtc+150.2.0.patch`, EAS `testflight` iOS builds.

## 2026-11-24 — Single WebRTC native pod (LiveKit fork)

**Decision:** Drop community `react-native-webrtc` (JitsiWebRTC). Use only `@livekit/react-native-webrtc` (LiveKitWebRTC) and alias `react-native-webrtc` → that package in Metro + `tsconfig` paths so P2P `NativeCallEngine` imports keep working. Keep `@config-plugins/react-native-webrtc` for Info.plist permissions. `ios.useFrameworks: "dynamic"` for Stripe SPM; LiveKit expo plugin with `addPodSources: false` (spec already on trunk).

**Why:** EAS 95–97 failed Install pods (Stripe static + duplicate LiveKitWebRTC sources). EAS 98 compiled then failed: `LiveKitWebRTC/RTCVideoSource.h` not found in target `react-native-webrtc` — dual WebRTC pods.

**Affects:** `package.json`, `metro.config.js`, `tsconfig.json`, `app.json`, EAS `testflight` iOS builds.

## 2026-11-24 — Mobile legacy recorder isolated during LiveKit cutover

**Decision:** App keeps ReplayKit / MediaProjection / view-shot capture in source as the P2P rollback. A lesson with join-readiness `media=livekit` still shows join consent (required for server egress), but hides the legacy Record toolbar, skips native capture + client finalize/upload, and does not stop the take when the app backgrounds. `INSTANT_RECORDING_CAPTURE_ENABLED` remains the final global kill switch after every environment completes cutover.

**Why:** Parity with web (`c294ac9`). Without this, LiveKit lessons still exposed Record / quality UI and lesson-end finalize reported “Nothing to save” because no local file existed.

**Affects:** `useInstantLessonRecording`, `MeetingChrome` / `RecordingBar` (already gated stop/pause), architecture self-check.

## 2026-11-21 — TestFlight builds point at the staging backend

**Decision:** The `testflight` EAS profile (and `npm run ota:testflight`) now targets **staging**: `EXPO_PUBLIC_API_BASE_URL=https://api-netqwix.online`, web origin `https://staging-netqwix.com`, `EXPO_PUBLIC_APP_ENV=staging` (Sentry environment). The `production` profile and the App Store build are untouched (`api-netqwix.com`). Media follows automatically: `mediaBases.ts` selects `data-staging.netqwix.com` for the `.online` API.

**How:** `testflight` sets `"environment": "preview"` so it loads the EAS **preview** environment instead of production's, and overrides the three URL keys it would otherwise inherit from `production.env` (profile `env` beats EAS env vars). The preview environment holds the same staging values plus the `pk_test_` Stripe publishable key, because `eas update` ignores `eas.json` env and reads only the EAS environment — so OTA updates on the `testflight` channel stay on staging. The `preview` build profile still pins the production API in `eas.json`; only its EAS-environment fallbacks changed.

**Consequences:** TestFlight testers hit staging data and Stripe test mode, so test accounts must exist on staging and the staging API must be running. `submit:testflight` uses `--profile production --latest`: it submits whatever build is latest, so do not run it right after a production build. Do not point a store (production-profile) build at staging or the reverse. LogRocket falls back to the code default id; `SENTRY_AUTH_TOKEN` comes from the preview environment.

**Affects:** `eas.json`, `package.json` (`ota:testflight`), EAS preview environment variables.

## 2026-11-21 — Mic-gap keep, ICE restart-only, heartbeat, no dual capture

**Decision:** Keep native takes through mic gaps. ICE `disconnected` never rebuilds the PC. Heartbeat stops at lesson end and is ignored if older than 2 minutes on next launch. Native screen-record does not also run view-shot + extra mic.

**Affects:** `NativeLessonScreenRecorder` iOS/Android, `NativeCallEngine`, `callRejoinStore`, `useMeetingPostCallFlow`, `useInstantLessonRecording`.

## 2026-11-21 — Keep Android / view-shot video when there is no audio

**Decision:** Android MediaMuxer can start after 2s without AAC so H.264 is not dropped. `stop()` keeps that file. View-shot mux uploads even without an audio track. Locker shows “Video (no audio)”.

**Affects:** `NativeLessonScreenRecorder.kt`, `useInstantLessonRecording.ts`, `sessionRecordingTake.ts`.

## 2026-11-21 — ICE grace, clip remount skip, reserve-after-file (batch 2–3)

**Decision:** ICE `disconnected` is not a rebuild. First-frame VideoView remount is skipped while `liveLessonCrashContext.lessonId` is set. `reserveRecordingTake` runs only after a file exists. Axios retries Cloudflare 52x once.

**Affects:** `NativeCallEngine.ts`, `ClipPlayer.tsx`, `useInstantLessonRecording.ts`, `api/client.ts`.

## 2026-11-21 — Live-lesson hang + empty recording (batch 1)

**Decision:** (1) ReplayKit `stopQuietly` waits for `stopCapture`; `#-5830 already recording` keeps the in-flight session. (2) `ClipPlayer` keys `VideoView` on `remoteUri` and `replaceAsync`s the cached file so https→file warmup does not remount `AVPlayerViewController`. (3) iOS keeps video-only ReplayKit files instead of deleting them.

**Why:** 20 Nov session `6b0089fe…`: clip remount hang, then `fallback_no_frames` on both phones. 17 Nov `no_audio_upload` deleted takes with thousands of video frames. LiveKit/server recording remains the end state (2026-10-31).

**Affects:** `modules/netqwix-meeting-native/ios/NativeLessonScreenRecorder.swift`, `ClipPlayer.tsx`, `useInstantLessonRecording.ts`.

## 2026-10 UX and structure overhaul

**Scope:** app only (`nq-mobile`). Live lessons (`src/features/calling/**`, `meeting/`) are out of scope for UI/structure work.

### Structure rules (enforced by lint / CI where noted)
- **Gates:** `npm run typecheck` (per-file baseline in `scripts/tsc-baseline.json`; update with `npm run typecheck:update-baseline` only after errors go *down*), `npm run lint`, `npm run test:app`. CI runs all three.
- **Components do not call `apiClient`.** Put the request in the feature's `api/` module and call it from a hook or query (`no-restricted-properties`, error).
- **Features do not import another feature's internals.** Shared booking logic lives in `features/booking-core/` (`useBookingPromo`, `useBookingClips`, `useBookingPayment`, wizard header/clips/payment/review chip). `scheduled-booking` may not import `instant-lesson` (lint error).
- **`lib/` must not import `features/`** (lint warning; existing imports are legacy).
- **Query keys** come from `lib/queryKeys.ts`; no inline `queryKey: [...]` tuples.
- **Large screens:** keep the `useXStyles` hook in a sibling `*Styles.ts`, pure helpers in `lib/`, small components in `components/`.
- **Typography/colour:** use `typography.*` and theme tokens. Literal `fontSize` and hex colours warn in lint. The app font is Poppins, and text styled only with a literal `fontSize`/`fontWeight` falls back to the system font. There is deliberately no global Text default, because it would also restyle live-lesson text.
- **Errors in lists:** use `ErrorState` (Retry) rather than showing an empty list after a failed load.
- **Alerts vs toasts:** toasts render beneath page-sheet modals, so inside wizards/modals use inline text or `Alert`.

### Navigation
- Tabs: Home, Sessions, Chats, Account. `BookNow` and `Capture` stay registered but hidden from the tab bar so existing `navigate("BookNow" | "Capture")` calls keep working. Account holds profile, wallet, videos, record a clip, friends, invite, notifications, support and settings.
- Avatar tap on Home opens Account.

### Scheduled booking
- Steps: Pick time (length, day, time) -> Review (promo, optional clips) -> Pay -> Confirm, then a "Booking confirmed" view inside the wizard. The primary action is pinned in a bottom bar (`ScheduleFooterSlotContext`).
- The expert profile hands off to the wizard from the profile Modal's `onDismiss` on iOS (a pageSheet presented while another is dismissing is dropped).

### Browse-first (guest) mode
- Off by default: `EXPO_PUBLIC_GUEST_BROWSE=1` shows the guest Home after the intro. Only `/trainer/top-trainers` is public on the API, so search, filters and availability still need sign-in. Enabling for everyone needs a backend change and a device test of the 401 path.

### Open items
Typography migration beyond the exact-match tokens; real navigator screens for the booking flow instead of modals; Sessions tab names; deep links to a specific booking; Home rail reduction.

## 2026-10 Phase 1 media + main tabs UX (Mobbin → UI kit)

**Scope:** Locker/media surfaces, capture stack, light meeting sheets (screenshot gallery, game plan modal), then Home · Sessions · Chats · Account tab roots. **Out:** dark `MeetingSurface` chrome, auth/onboarding, booking wizards, wallet depth, ChatRoom.

**Reference patterns (Mobbin / product):** video library grid + segmented Mine/Library; recording list with hero thumb + status pill; capture → label → upload with pinned primary CTA; 2-up media cards (~48% width) for screenshots/game-plan frames.

**Done criteria per surface:**
- Screen job clear (subtitle or section label via i18n).
- `useThemeColors()` / tokens; `layout.minTapTarget` 44px on icon controls.
- Loading: shape-matched skeletons; errors: `ErrorState` + retry on lists.
- Shared locker card anatomy where applicable: thumb → meta → title → notes.
- Gates: `npm run typecheck`, `npm run lint`, `npm run test:app`.

**Surfaces checklist**

| Surface | Primary file | Phase 1 |
|---------|--------------|---------|
| Videos | `ClipsScreen.tsx` | done |
| Session recordings | `GamePlansScreen` `mode=recordings` | done |
| Game plans | `GamePlansScreen` | done |
| Library submissions | `MyLibrarySubmissionsScreen.tsx` | done |
| Capture / library / upload | `CaptureNavigator` screens | done |
| Viewer / upload modals | `LockerViewerModal`, overlay sheet chrome | done |
| Screenshot details | `SessionScreenshotDetailsModal.tsx` | done |
| Screenshot gallery | `SessionScreenshotSheet.tsx` | done |
| In-call game plan | `SessionGamePlanModal.tsx` | done |
| Home / Sessions / Chats / Account | tab root screens | done |

## 2026-10 iOS TestFlight without paid EAS Build

**Default:** `npm run deploy:testflight:local` — `eas build --local` on a Mac with full Xcode, then `eas submit` with the existing `testflight` profile in `eas.json`. Does **not** consume EAS **cloud** iOS build quota.

**Cloud** `npm run deploy:testflight` only when under the Expo free monthly iOS build limit.

**Preflight:** `store:preflight` + `store:preflight:ios-local` (Xcode, patches, clean git, typecheck, lint). See `docs/store-and-release/STORE_RELEASE.md`.

## 2026-10 — Scroll, sticky and icon rules (mobile UI)

**Scroll.** A page has one scroll. Titles, banners, calendars and promo cards are list headers or rows and scroll away. Do not stack a fixed title + fixed tabs + fixed calendar above a short list (that left Sessions with a thin scroll area).

**Sticky.** Pin only the control that is used while scrolling: the tab/segment switcher or the search bar. Use `StickyBar` as row 0 of a FlashList with `stickyHeaderIndices={[0]}`. Never pin titles, banners, day headings or decorative content. Bottom action bars (`StickyCtaBar`) stay fixed only on booking/checkout screens.

**Loading / error / empty** states render as rows under the sticky control so the user can still switch tabs while loading.

**Icons.** Icons in a rounded tile use `IconTile` (sizes sm 30, md 40, lg 52, xl 56; tone from `SettingsTone`). Bare icons use `Icon` at 16 / 20 / 24. List and settings rows get their tile colour from the section tone (`SettingsAccordion tone`), destructive rows use the danger tone.

**Settings order.** Profile + quick jump, Invite, Expert, Storage, Security, Privacy, Friend sharing, Notifications, Appearance, Regional, Help & support, About & legal, Session, Danger zone. Help rows: FAQ, Chat with support, Contact us, Report a problem, Share feedback, Replay tour.

Applied to: Sessions, Friends (list tabs), Community (title scrolls, search pinned). Still to apply: Chats, Notifications, Clips, Game plans, Transactions and other long lists.

## 2026-10 — Page headers (nav owns the title)

`AppScreenHeader` / `Header` is the only page title. Do not add an in-page `titleLg` that repeats the nav string, and do not add a muted “what this page means” explainer under it.

Keep in-content copy that is not chrome: live stats, form-step hints, empty/error states, list-row subtitles, auth layouts with no nav bar, and feature promo cards (e.g. invite referral).

Applied across tab roots and stack screens. `SettingsPageHero` and `LockerScreenIntro` were removed.

## 2026-11-04 — Zizzy opens as stack screen; quieter FAB; live call panel

**Decision:** On tabs, the Zizzy FAB navigates to root stack `AIAssistant` (real push + back) instead of a full-height Sheet. The pre-join lobby remounts `ZizzyHost host="meeting"` with a shorter bottom call-panel (~34% height). The joined live lesson does not show Zizzy (`ZIZZY_PLACES["live-lesson"].show` is false; no meeting host on the call). FAB drops the looping pulse, uses a smaller softer button, and hides while the stack assistant is focused.

**Why:** Full-height sheet felt heavy; staying on the call requires an overlay, not a stack push.
**Affects:** `ZizzyHost`, `AIFloatingButton`, `RootNavigator`, `MeetingRouter`, `zizzyStore.stackOpen`.

## 2026-11-27 — Pin EAS iOS image to sdk-58; gate local builds on Xcode 27

**Decision:** Set `ios.image: "sdk-58"` on development/preview/production in `eas.json` (Xcode 27.1 / iOS 27 SDK). Fail `scripts/ios-local-preflight.sh` when host Xcode major &lt; 27.

**Why:** Build 117 was uploaded via `deploy:testflight:local` on this Mac’s **Xcode 26.6**, so App Store Connect emailed ITMS-90725 again even after the SDK 58 upgrade. Cloud `auto` would have been fine; local builds ignore the EAS image pin. Until the Mac is on Xcode 27+, use cloud TestFlight deploy.

**Affects:** `eas.json`, `scripts/ios-local-preflight.sh`, `docs/store-and-release/STORE_RELEASE.md`.

## 2026-11-21 — Expo SDK 55 → 58 (App Store ITMS-90725, iOS 27 SDK)

**Decision:** Upgrade `nq-mobile` from Expo SDK 55 (RN 0.83, Xcode 26.2 EAS image) to SDK 58 (RN 0.88.1, React 19.3, Xcode 27.1 via the default `auto` image). Skipped SDK 56/57: SDK 56 and early 57 have a Hermes V1 memory regression, and SDK 57's image is still Xcode 26.6.

**Why:** Apple warned (ITMS-90725) that from April 2027 uploads must be built with the iOS 27 SDK. Xcode 27 images only launch on iOS 27 if the app uses the UIKit scene life cycle; SDK 55 had no SceneDelegate, SDK 58's template does.

**Code changes forced by the upgrade:** `InteractionManager` removed from RN core (replaced by double `requestAnimationFrame`); `StyleSheet.absoluteFillObject` removed (→ `absoluteFill`); Skia paths are immutable (`Skia.PathBuilder` + `.build()`); expo-file-system `FileHandle.readBytes` is async; RN `View`/`ScrollView`/`TextInput` ref types (`ViewInstance` etc.); react-native-webview 14 has no `ref` typing (`TypedWebView`); TS 6 (`baseUrl` removed, explicit `types`/`rootDir`).

**Dependency pins:** `react-test-renderer` 19.3.0 (19.3.1 needs React 19.3.1); `react-native-callkeep` 4.3.16 and `react-native-incall-manager` 4.2.1 pinned so their patches keep applying; `patches/react-native+0.88.1.patch` re-made (the 0.81.5 one was stale).

**Before shipping:** Fixed in 2026-11-25 — `runtimeVersion` is now pinned to `"1.0.1"` (was `appVersion` / `"1.0.0"`). Prefer `fingerprint` later. Also: `pnpm-lock.yaml` is stale next to `package-lock.json`.

## 2026-12-13 — Remove LogRocket, turn PostHog replay off in store builds

**Decision:** Removed `@logrocket/react-native` (SDK, Expo plugin, Maven repo, `src/lib/logrocket.ts`, Sentry session-URL hook, API header). `LogRocketAuthBridge` is now `AuthIdentityBridge` (PostHog and Sentry identity only). Set `EXPO_PUBLIC_POSTHOG_REPLAY=0` for `production` and `testflight` in `eas.json`.

**Why:** The App Review notes said there were no session-replay SDKs, but PostHog replay defaulted on and LogRocket was compiled in (off at runtime). A reviewer finding screen recording after reading that is a 5.1 rejection risk. Phone number was also made optional at sign-up (5.1.1(v)).

**Affects:** `app.json`, `eas.json`, `package.json`, `AppRoot.tsx`, `api/client.ts`, `sentry.ts`, `docs/store-and-release/APP_PRIVACY_ANSWERS.md`, review notes in `store.config.json` (gitignored; push with `eas metadata:push`). Needs a new native build.
