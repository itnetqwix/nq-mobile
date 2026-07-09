import { emailShareNeedsStorageCheck } from "../emailShareStorageLogic";

describe("emailShareStorage", () => {
  it("only existing NetQwix users need storage pre-check", () => {
    expect(
      emailShareNeedsStorageCheck({
        email: "a@b.com",
        recipientType: "existing_user",
        canAcceptUpload: true,
        message: "",
      })
    ).toBe(true);
    expect(
      emailShareNeedsStorageCheck({
        email: "a@b.com",
        recipientType: "new_invitee",
        canAcceptUpload: true,
        message: "",
      })
    ).toBe(false);
    expect(
      emailShareNeedsStorageCheck({
        email: "a@b.com",
        recipientType: "self",
        canAcceptUpload: false,
        message: "",
      })
    ).toBe(false);
  });
});
