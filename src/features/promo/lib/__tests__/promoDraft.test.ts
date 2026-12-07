import { draftFromForm, formFromDraft, validatePromoDraft } from "../promoDraft";

const base = draftFromForm({
  code: "COACH20",
  discount_type: "percentage",
  discount_value: 15,
  start_date: "2026-01-01",
  end_date: "2026-03-01",
});

describe("promo draft", () => {
  it("accepts a valid code and converts numbers back", () => {
    expect(validatePromoDraft(base)).toEqual({});
    expect(formFromDraft({ ...base, discount_value: "12.5" }).discount_value).toBe(12.5);
    expect(formFromDraft(base).usage_limit).toBe(0);
  });
  it("rejects over 100 percent, bad dates and wrong order", () => {
    expect(validatePromoDraft({ ...base, discount_value: "120" }).discount_value).toBeDefined();
    expect(validatePromoDraft({ ...base, start_date: "2026-02-30" }).start_date).toBeDefined();
    expect(validatePromoDraft({ ...base, end_date: "2025-12-01" }).end_date).toBeDefined();
  });
});
