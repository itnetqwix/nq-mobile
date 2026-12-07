import { isDate, isEmail, isPhone, maskAmount, maskDate } from "../validators";

describe("form validators", () => {
  it("checks email and phone", () => {
    expect(isEmail("a@b.co")).toBe(true);
    expect(isEmail("a@b")).toBe(false);
    expect(isPhone("+1 (555) 123-4567")).toBe(true);
    expect(isPhone("12345")).toBe(false);
    expect(isPhone("555-CALL-NOW")).toBe(false);
  });
  it("masks and checks dates", () => {
    expect(maskDate("20261231")).toBe("2026-12-31");
    expect(isDate("2026-02-28")).toBe(true);
    expect(isDate("2026-02-30")).toBe(false);
  });
  it("keeps partial decimals while typing", () => {
    expect(maskAmount("12.")).toBe("12.");
    expect(maskAmount("12.345")).toBe("12.34");
    expect(maskAmount("$1,5")).toBe("1.5");
  });
});
