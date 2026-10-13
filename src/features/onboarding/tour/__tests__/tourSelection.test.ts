import { replayTourFor, selectTour, TOUR_STEPS, TOUR_VERSIONS, VISIBLE_TABS } from "../tourSteps";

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

  it("only spotlights Schedule/Chats for approved trainers (they are locked in review)", () => {
    const targets = TOUR_STEPS.trainer_intro.map((s) => s.targetId);
    expect(targets).not.toContain("tab.Schedule");
    expect(targets).not.toContain("tab.Chats");
  });

  it("every tab target is a visible tab", () => {
    for (const steps of Object.values(TOUR_STEPS)) {
      for (const s of steps) {
        if (s.targetId?.startsWith("tab.")) {
          expect(VISIBLE_TABS).toContain(s.targetId.slice(4));
        }
      }
    }
  });
});
