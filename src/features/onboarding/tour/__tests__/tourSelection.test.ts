import fs from "fs";
import path from "path";
import { replayTourFor, selectTour, selectWelcome, TOUR_STEPS, TOUR_VERSIONS } from "../tourSteps";

describe("selectTour", () => {
  it("never auto-shows to existing (non-eligible) users", () => {
    expect(selectTour({ eligible: false, accountType: "Trainee", reviewStatus: null, progress: null })).toBeNull();
    expect(selectTour({ eligible: false, accountType: "Trainer", reviewStatus: "confirmed", progress: null })).toBeNull();
  });

  it("shows the trainee tour once", () => {
    expect(selectTour({ eligible: true, accountType: "Trainee", reviewStatus: null, progress: null })).toBe("trainee");
    expect(
      selectTour({ eligible: true, accountType: "Trainee", reviewStatus: null, progress: { trainee: { version: TOUR_VERSIONS.trainee } } })
    ).toBeNull();
  });

  it("re-shows a tour when its version is bumped", () => {
    expect(
      selectTour({ eligible: true, accountType: "Trainee", reviewStatus: null, progress: { trainee: { version: TOUR_VERSIONS.trainee - 1 } } })
    ).toBe("trainee");
  });

  it("runs the trainer intro during review and the approved tour after approval", () => {
    expect(selectTour({ eligible: true, accountType: "Trainer", reviewStatus: "under_review", progress: null })).toBe("trainer_intro");
    expect(selectTour({ eligible: true, accountType: "Trainer", reviewStatus: "feedback", progress: null })).toBe("trainer_intro");
    expect(selectTour({ eligible: true, accountType: "Trainer", reviewStatus: "confirmed", progress: null })).toBe("trainer_approved");
    expect(
      selectTour({
        eligible: true,
        accountType: "Trainer",
        reviewStatus: "confirmed",
        progress: { trainer_intro: { version: 1 } },
      })
    ).toBe("trainer_approved");
  });

  it("shows nothing for rejected / unknown trainers or other roles", () => {
    expect(selectTour({ eligible: true, accountType: "Trainer", reviewStatus: "rejected", progress: null })).toBeNull();
    expect(selectTour({ eligible: true, accountType: "Trainer", reviewStatus: null, progress: null })).toBeNull();
    expect(selectTour({ eligible: true, accountType: "Admin", reviewStatus: null, progress: null })).toBeNull();
  });

  it("replay ignores completion state", () => {
    expect(replayTourFor("Trainee", null)).toBe("trainee");
    expect(replayTourFor("Trainer", "confirmed")).toBe("trainer_approved");
    expect(replayTourFor("Trainer", "under_review")).toBe("trainer_intro");
  });

  it("welcomes only people who have not seen any tour", () => {
    const base = { eligible: true, accountType: "Trainer", reviewStatus: "confirmed" as const };
    expect(selectWelcome({ ...base, progress: null })).toBe("trainer_approved");
    expect(selectWelcome({ ...base, progress: { trainer_intro: { version: 1 } } })).toBeNull();
    expect(selectWelcome({ ...base, eligible: false, progress: null })).toBeNull();
  });

  it("never opens a locked page during profile review", () => {
    const routes = TOUR_STEPS.trainer_intro.map((s) => s.route);
    for (const locked of ["sessions", "chats", "wallet"]) expect(routes).not.toContain(locked);
  });

  it("has tour copy in every locale", () => {
    const dir = path.join(__dirname, "../../../../i18n/locales");
    const keys = Object.values(TOUR_STEPS)
      .flat()
      .flatMap((s) => [s.titleKey, s.bodyKey, ...s.bulletKeys]);
    for (const file of fs.readdirSync(dir).filter((f) => f.endsWith(".json"))) {
      const json = JSON.parse(fs.readFileSync(path.join(dir, file), "utf8"));
      const missing = keys.filter((k) => typeof k.split(".").reduce((n: any, p) => n?.[p], json) !== "string");
      expect({ file, missing }).toEqual({ file, missing: [] });
    }
  });
});
