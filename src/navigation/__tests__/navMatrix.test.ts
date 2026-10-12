import { AccountType } from "../../constants/accountType";
import { navMatrixFor } from "../navMatrix";

const labels = (entries: { label: string }[]) => entries.map((e) => e.label);
const ids = (entries: { id: string }[]) => entries.map((e) => e.id);

/** Items that now live in the Account tab and must not be repeated in the drawer. */
const ACCOUNT_ONLY = ["wallet", "clips", "gamePlans", "sessionRecordings", "notifications", "reportIssue", "settings"];

describe("drawer is navigation only", () => {
  it("trainee drawer", () => {
    const drawer = navMatrixFor("drawer", AccountType.TRAINEE);
    expect(labels(drawer)).toEqual(["Home", "Sessions", "Book Expert", "Friends", "NQ Community", "Contact Us", "About Us"]);
  });

  it("trainer drawer adds Practice Session and has no Book Expert", () => {
    const drawer = navMatrixFor("drawer", AccountType.TRAINER);
    expect(labels(drawer)).toEqual(["Home", "Sessions", "Friends", "NQ Community", "Practice Session", "Contact Us", "About Us"]);
  });

  it("guest drawer is the minimum", () => {
    const drawer = navMatrixFor("drawer", null, undefined, { guest: true });
    expect(labels(drawer)).toEqual(["Home", "Book Expert", "Contact Us", "About Us"]);
  });

  it.each([AccountType.TRAINEE, AccountType.TRAINER])("%s drawer repeats nothing from Account", (role) => {
    const drawerIds = ids(navMatrixFor("drawer", role));
    for (const id of ACCOUNT_ONLY) expect(drawerIds).not.toContain(id);
  });
});
