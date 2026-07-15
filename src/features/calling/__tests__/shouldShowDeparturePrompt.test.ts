import { shouldShowDeparturePrompt } from "../sessionDeparturePromptLogic";

describe("shouldShowDeparturePrompt", () => {
  it("hides Stay/End from the user who just left", () => {
    expect(
      shouldShowDeparturePrompt({
        myUserId: "trainer-1",
        departedUserId: "trainer-1",
      })
    ).toBe(false);
  });

  it("shows Stay/End to the partner", () => {
    expect(
      shouldShowDeparturePrompt({
        myUserId: "trainee-1",
        departedUserId: "trainer-1",
      })
    ).toBe(true);
  });

  it("allows prompt when departedUserId is missing (status recovery path)", () => {
    expect(
      shouldShowDeparturePrompt({ myUserId: "trainee-1", departedUserId: null })
    ).toBe(true);
  });
});
