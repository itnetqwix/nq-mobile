# Maestro critical paths (NET-38)

Map of money/trust flows → Maestro files. CI validates structure on every PR; full device smoke is weekly/manual.

| Critical path | Flow file | Notes |
|---------------|-----------|--------|
| Auth (trainee login step) | `flows/login-trainee.yaml` | Shared step; used by booking flows |
| Auth open gate | `flows/open-auth.yaml` | Guest → Login when needed |
| Sign-in happy path | `auth-signin.yaml` | Email/password → Book Expert |
| Sign-in invalid credentials | `auth-signin-invalid.yaml` | Wrong password stays on auth |
| Forgot password | `auth-forgot-password.yaml` | Reset email dialog |
| Magic link request | `auth-magic-link.yaml` | Request + code screen (OTP out-of-band) |
| Sign-up navigation | `auth-signup-navigation.yaml` | Login ↔ Signup ↔ Forgot ↔ Magic |
| Sign-up enthusiast steps | `auth-signup-trainee.yaml` | Wizard through profile/verify shell |
| Scheduled book (wizard) | `scheduled-booking-wizard.yaml` | datetime → pay → confirm |
| Scheduled + upcoming | `scheduled-book-call-gameplan.yaml` | Book then surface Upcoming |
| Instant book → join | `instant-book-accept-join-end.yaml` | Needs trainer accept (2-device) |
| Wallet top-up + book/cancel | `wallet-topup-book-cancel.yaml` | Pay + cancel/refund chip |

## Habit

```bash
# Every PR (CI): structure + payment unit regressions
npm run test:e2e:validate
npm run test:phase4
npm run store:preflight

# Before TestFlight / Play
npm run store:preflight
# then: npm run deploy:testflight | deploy:play-internal

# Device smoke (secrets + MAESTRO_E2E_ENABLED)
npm run test:e2e
# or GitHub → Maestro E2E → Run workflow
```

## EAS profiles

| Profile | Use |
|---------|-----|
| `development` | Dev client on device |
| `preview` | Internal APK / ad-hoc |
| `production` | Store (`autoIncrement`) |

See `eas.json` + `docs/store-and-release/STORE_RELEASE.md`.
