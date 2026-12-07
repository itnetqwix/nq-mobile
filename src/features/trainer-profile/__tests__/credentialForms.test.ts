import { cleanCredential, maskMonth, validateCredential } from "../lib/credentialForms";

const NOW = new Date("2026-12-07T00:00:00Z");
const job = { title: "Coach", location: "Austin", start_date: "2020-03" };

describe("credential forms", () => {
  it("masks months as they are typed", () => {
    expect(maskMonth("2024")).toBe("2024");
    expect(maskMonth("202403")).toBe("2024-03");
    expect(maskMonth("2024-03-99")).toBe("2024-03");
  });

  it("requires the required fields instead of dropping the entry", () => {
    expect(Object.keys(validateCredential("certificates", {}, NOW))).toEqual(["title", "issuer"]);
  });

  it("rejects bad, future and out-of-order dates", () => {
    expect(validateCredential("work_experience", { ...job, start_date: "2020-13" }, NOW).start_date).toBeDefined();
    expect(validateCredential("work_experience", { ...job, start_date: "2031-01" }, NOW).start_date).toBe("trainerProfile.errFuture");
    expect(validateCredential("work_experience", { ...job, end_date: "2019-01" }, NOW).end_date).toBe("trainerProfile.errOrder");
  });

  it("allows a certificate that expires in the future", () => {
    const cert = { title: "CPR", issuer: "Red Cross", issued_at: "2025-01", expires_at: "2029-01" };
    expect(validateCredential("certificates", cert, NOW)).toEqual({});
  });

  it("ignores and removes the end date of a current role", () => {
    const current = { ...job, is_current: true, end_date: "junk" };
    expect(validateCredential("work_experience", current, NOW)).toEqual({});
    expect(cleanCredential(current)).not.toHaveProperty("end_date");
  });
});
