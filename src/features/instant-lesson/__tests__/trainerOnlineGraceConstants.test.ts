import {
  TRAINER_ONLINE_GRACE_MS,
  TRAINER_ONLINE_GRACE_WARNING_MS,
} from "../trainerOnlineGraceConstants";

describe("trainerOnlineGraceConstants", () => {
  it("matches the 1-hour product rule with a 5-minute warning lead", () => {
    expect(TRAINER_ONLINE_GRACE_MS).toBe(60 * 60 * 1000);
    expect(TRAINER_ONLINE_GRACE_WARNING_MS).toBe(5 * 60 * 1000);
    expect(TRAINER_ONLINE_GRACE_WARNING_MS).toBeLessThan(TRAINER_ONLINE_GRACE_MS);
  });
});
