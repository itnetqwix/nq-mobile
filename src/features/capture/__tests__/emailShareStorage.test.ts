import { emailShareNeedsStorageCheck } from "../emailShareStorageLogic";

describe("emailShareStorage", () => {
  it("only existing NetQwix users need storage pre-check", () => {
    expect(
      emailShareNeedsStorageCheck({
        recipientType: "existing_user",
      })
    ).toBe(true);
    expect(
      emailShareNeedsStorageCheck({
        recipientType: "new_invitee",
      })
    ).toBe(false);
    expect(
      emailShareNeedsStorageCheck({
        recipientType: "self",
      })
    ).toBe(false);
  });
});
