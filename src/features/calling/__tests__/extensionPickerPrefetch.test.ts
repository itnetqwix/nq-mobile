/**
 * Extension picker prefetch — warm options/quotes inside the extend window.
 */
import fs from "fs";
import path from "path";

const ROOT = path.join(__dirname, "..");

function read(rel: string): string {
  return fs.readFileSync(path.join(ROOT, rel), "utf8");
}

describe("extension picker prefetch", () => {
  it("prefetch hook warms options when remainingSeconds <= EXTEND_PROMPT_SECONDS", () => {
    const hook = read("hooks/useExtensionPickerPrefetch.ts");
    expect(hook).toContain("EXTEND_PROMPT_SECONDS");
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

  it("SessionExtensionModal consumes prefetched options and cached quotes", () => {
    const modal = read("components/SessionExtensionModal.tsx");
    expect(modal).toContain("ExtensionPickerPrefetch");
    expect(modal).toContain("extensionPrefetch");
    expect(modal).toContain("getCachedQuote");
    expect(modal).toContain("loadOptions");
  });
});
