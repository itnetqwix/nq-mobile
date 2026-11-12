/**
 * Assert-based check for listing availability stamp vs scheduled bookability.
 * Run: npx tsx src/lib/trainer/bookability.check.ts
 */
import { getTrainerBookability } from "./bookability";

function assert(cond: unknown, msg: string) {
  if (!cond) throw new Error(msg);
}

const ready = {
  status: "approved",
  account_type: "Trainer",
  trainer_verification: { onboarding_step: "completed" },
  extraInfo: {
    bio: "Coach",
    hourly_rate: 80,
    availabilityInfo: {
      availability: { Mon: [{ start: "9:00 AM", end: "12:00 PM" }] },
    },
  },
};

const noHours = {
  ...ready,
  extraInfo: { bio: "Coach", hourly_rate: 80 },
};

assert(
  getTrainerBookability(noHours).reasons.includes("missing_availability"),
  "scheduled booking requires weekly hours"
);
assert(
  getTrainerBookability(noHours, { requireAvailability: false }).ok === true,
  "instant does not require weekly hours"
);
assert(
  getTrainerBookability({
    ...noHours,
    has_published_availability: true,
  }).reasons.includes("missing_availability") === false,
  "listing stamp true should allow schedule even without extraInfo hours"
);
assert(
  getTrainerBookability({
    ...ready,
    extraInfo: { bio: "Coach", hourly_rate: 80 },
    has_published_availability: false,
  }).reasons.includes("missing_availability"),
  "listing stamp false should hide schedule"
);

console.log("bookability.check.ts (mobile): ok");
