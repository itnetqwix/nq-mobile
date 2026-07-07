import {
  TRAINER_ONLINE_GRACE_MS,
  TRAINER_ONLINE_GRACE_WARNING_MS,
} from "../trainerOnlineGraceConstants";

describe("trainerOnlineGraceConstants", () => {
  it("matches the 15-minute product rule with a 2-minute warning lead", () => {
    expect(TRAINER_ONLINE_GRACE_MS).toBe(15 * 60 * 1000);
    expect(TRAINER_ONLINE_GRACE_WARNING_MS).toBe(2 * 60 * 1000);
    expect(TRAINER_ONLINE_GRACE_WARNING_MS).toBeLessThan(TRAINER_ONLINE_GRACE_MS);
  });
});
