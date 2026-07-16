import { replaceLegacyRoleTerms, getRoleTerm } from "../terminology";
import { localizeNotificationCopy } from "../notificationCopy";

describe("role terminology", () => {
  it("rewrites legacy Trainer/Trainee nouns", () => {
    expect(replaceLegacyRoleTerms("Trainer content unlocked for Trainee")).toBe(
      "Expert content unlocked for Enthusiast"
    );
    expect(replaceLegacyRoleTerms("your coach")).toBe("your Expert");
  });

  it("exposes Expert / Enthusiast fallbacks", () => {
    expect(getRoleTerm("trainer")).toBe("Expert");
    expect(getRoleTerm("trainee")).toBe("Enthusiast");
  });

  it("falls back to rewrite when kind i18n is unavailable", () => {
    const out = localizeNotificationCopy(
      "Trainer content unlocked",
      "View coach clips",
      { kind: "session_content_grant" }
    );
    expect(out.title).toContain("Expert");
  });
});
