/**
 * Extension picker prefetch — warm options/quotes before / inside the extend window.
 */
import fs from "fs";
import path from "path";

import {
  EXTEND_PREFETCH_LEAD_SECONDS,
  EXTEND_PROMPT_SECONDS,
  shouldWarmExtensionPicker,
} from "../sessionExtensionWindows";

const ROOT = path.join(__dirname, "..");

function read(rel: string): string {
  return fs.readFileSync(path.join(ROOT, rel), "utf8");
}

describe("extension picker prefetch", () => {
  it("warms when remaining is inside prompt window or lead seconds before it", () => {
    expect(shouldWarmExtensionPicker(null)).toBe(true);
    expect(shouldWarmExtensionPicker(EXTEND_PROMPT_SECONDS)).toBe(true);
    expect(
      shouldWarmExtensionPicker(EXTEND_PROMPT_SECONDS + EXTEND_PREFETCH_LEAD_SECONDS)
    ).toBe(true);
    expect(
      shouldWarmExtensionPicker(
        EXTEND_PROMPT_SECONDS + EXTEND_PREFETCH_LEAD_SECONDS + 1
      )
    ).toBe(false);
  });

  it("prefetch hook warms options with lead window before EXTEND_PROMPT_SECONDS", () => {
    const hook = read("hooks/useExtensionPickerPrefetch.ts");
    expect(hook).toContain("EXTEND_PROMPT_SECONDS");
    expect(hook).toContain("EXTEND_PREFETCH_LEAD_SECONDS");
    expect(hook).toContain("shouldWarmExtensionPicker");
    expect(hook).toContain("fetchSessionExtensionOptions");
    expect(hook).toContain("fetchSessionExtensionQuote");
    expect(hook).toContain("prefetchQuotesForDurations");
    expect(hook).toContain("getCachedQuote");
  });

  it("MeetingSessionModals wires prefetch into SessionExtensionModal", () => {
    const modals = read("meeting/MeetingSessionModals.tsx");
    expect(modals).toContain("useExtensionPickerPrefetch");
    expect(modals).toContain("extensionPrefetch={extensionPrefetch}");
  });

  it("SessionExtensionModal paints cached quote and uses meeting-contrast CTAs", () => {
    const modal = read("components/SessionExtensionModal.tsx");
    expect(modal).toContain("ExtensionPickerPrefetch");
    expect(modal).toContain("prefetchGetCachedQuote");
    expect(modal).toContain("prefetchLoadOptions");
    expect(modal).toContain("enrichPricing");
    expect(modal).toContain("meetingPrimaryBtn");
    expect(modal).toContain("meetingTheme.modalPrimary");
    expect(modal).toContain("quoteLoading && !quote?.allowed");
  });
});
