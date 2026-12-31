# nq-mobile docs

Structure rules and decisions are in [`decisions.md`](decisions.md). The API contract [`openapi.mobile.json`](openapi.mobile.json) stays at the docs root: CI checks it (`.github/workflows/test.yml`) and `scripts/sync-openapi-contract.ts` writes it.

## architecture-and-design/

| File | What it is |
|---|---|
| `APPLICATION_SYSTEM_DOCUMENTATION.md` | Map of the product, each repo's role and the cross-repo flows. |
| `PAYMENT_FLOW_SIMPLE_GUIDE.md` | Non-technical guide to how money moves. |
| `PERFORMANCE_STACK.md` | Phased performance rollout (mobile and backend). |
| `QUERY_PERSIST.md` | What React Query persists and what it never persists (NET-36). |
| `PUSH_PREFS_PARITY.md` | Push preference contract across web, mobile and API (NET-41). |
| `TRAINER_VERIFICATION.md` | Trainer identity verification flow (OTP, face liveness, admin review). |

## ux-and-accessibility/

| File | What it is |
|---|---|
| `A11Y_BASELINE.md` | Accessibility baseline for auth and pay/booking. |
| `MOBILE_UI_PHASES.md` | Phased plan for responsive layout, loading states and performance. |
| `UX_MOTION.md` | Motion tokens and rules for scroll, open and close. |

## qa-and-testing/

| File | What it is |
|---|---|
| `CRITICAL_FLOWS_E2E.md` | Manual end-to-end checklist to run before release. |
| `DEVICE_QA_TRACKER.md` | Physical device sign-off matrix, used with the checklist above. |
| `MAESTRO_CRITICAL_PATHS.md` | Map of money and trust flows to Maestro flow files (NET-38). |

## store-and-release/

| File | What it is |
|---|---|
| `STORE_RELEASE.md` | TestFlight and Google Play build and submit guide. |
| `APP_STORE_REVIEW.md` | App Review resubmission runbook (Guideline 2.1). |
| `APP_PRIVACY_ANSWERS.md` | App Store Connect App Privacy answers. |
| `OWNER_STORE_HANDOFF.md` | Steps the owner finishes in Connect, Play and EAS. |
| `NetQwix_TestFlight_CEO_Brief.pdf` | CEO checklist and recording shot list, built by `scripts/ceo_testflight_brief.py`. |
| `app-review-notes.template.txt` | Notes to paste into App Review Information. |
| `app-review-notes.ready.txt` | Filled-in review notes. |
| `app-review-notes.local.txt` | Local review notes (gitignored). |
