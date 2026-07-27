# Push prefs parity — web ↔ mobile ↔ API (NET-41)

## Shared contract

| Field | API | Web | Mobile |
|-------|-----|-----|--------|
| Category × channel matrix (`messages/bookings/payments/marketing` × push/email/sms) | `GET/PUT /notifications/preferences` | `NotificationPrefsPanel` | `NotificationPreferencesScreen` |
| Booking reminder cadence | same PUT | Yes | Yes |
| Mute until | `POST /notifications/mute` | Yes | Yes |
| Quiet hours | `POST /notifications/quiet-hours` | Yes | `QuietHoursSheet` |

Defaults must stay identical in:

- `netqwix_frontend_v2/services/api/notifications/notificationPrefs.service.ts`
- `nq-mobile/src/features/notifications/api/notificationsPrefsApi.ts`

## Expo push token registry

| Step | Where |
|------|--------|
| Permission | `ensureNotificationPermissions` / Settings |
| Register | `POST /notifications/register-push-token` via `registerDevicePushToken()` |
| Unregister | `DELETE …/unregister-push-token/:deviceId` on sign-out |
| Health | Settings → Notification preferences shows last register result (`getPushRegistryHealth`) |

Health statuses: `ok` | `no_permission` | `no_device` | `register_failed` | `unknown`.

## Web-push VAPID

Keys live in backend env: `WEB_PUSH_PUBLIC_KEY`, `WEB_PUSH_PRIVATE_KEY`.

Rotation runbook: `nq-backend-main/docs/VAPID_ROTATION.md`.
