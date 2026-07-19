/**
 * Assert-based check for mobile profile completion professional steps.
 * Run: npx tsx src/features/onboarding/__tests__/profileCompletion.check.ts
 */
import { AccountType } from "../../../constants/accountType";
import { computeProfileCompletion } from "../profileCompletion";

function assert(cond: unknown, msg: string) {
  if (!cond) throw new Error(msg);
}

const notesOnly = computeProfileCompletion(
  { extraInfo: { credentials_and_affiliations: "USPTA notes" } },
  AccountType.TRAINER
);

assert(
  !notesOnly.steps.find((s) => s.id === "certificates")?.done,
  "free-text notes must not complete certificates"
);
assert(
  !notesOnly.steps.find((s) => s.id === "work_experience")?.done,
  "free-text notes must not complete work experience"
);
assert(
  !notesOnly.steps.find((s) => s.id === "education")?.done,
  "free-text notes must not complete education"
);

const filled = computeProfileCompletion(
  {
    extraInfo: {
      certificates: [{ title: "PTR", issuer: "PTR" }],
      work_experience: [
        { title: "Coach", location: "NY", start_date: "2020-01" },
      ],
      degrees: [{ degree: "BSc", institution: "State U" }],
    },
  },
  AccountType.TRAINER
);

assert(filled.steps.find((s) => s.id === "certificates")?.done, "certs");
assert(filled.steps.find((s) => s.id === "work_experience")?.done, "work");
assert(filled.steps.find((s) => s.id === "education")?.done, "education");

console.log("profileCompletion.check.ts (mobile): ok");
