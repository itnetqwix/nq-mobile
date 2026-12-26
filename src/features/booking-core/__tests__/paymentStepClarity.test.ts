/** What the user reads before paying: when the lesson is, and what a cancellation returns. */
import { readFileSync } from "fs";
import path from "path";
import en from "../../../i18n/locales/en.json";

const read = (file: string) => readFileSync(path.join(__dirname, "../..", file), "utf8");

it("says the cancellation percentages are refunds", () => {
  expect(en.sessions.cancelPolicyTierFirst).toContain("{{percent}}% refund");
  expect(en.sessions.cancelPolicyTierUnder).toContain("{{percent}}% refund");
});

it("shows the date and time of a scheduled lesson on the payment step", () => {
  expect(read("booking-core/components/WizardStepPayment.tsx")).toContain(
    "<Text style={styles.summaryValue}>{whenLabel}</Text>"
  );
  expect(read("scheduled-booking/ScheduledBookingWizardModal.tsx")).toContain(
    "whenLabel={w.sessionTimeSummary}"
  );
});
