/** Trainers must reopen the app within this window to stay visible for instant booking. */
export const TRAINER_ONLINE_GRACE_MS = 60 * 60 * 1000;
/** Fire “Still online?” this long before grace expires (≈55 min after background). */
export const TRAINER_ONLINE_GRACE_WARNING_MS = 5 * 60 * 1000;
