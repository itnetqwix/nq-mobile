import { AccountType } from "../../constants/accountType";
import { navMatrixFor } from "../navMatrix";

const labels = (entries: { label: string }[]) => entries.map((e) => e.label);
const ids = (entries: { id: string }[]) => entries.map((e) => e.id);

/** Items that now live in the Account tab and must not be repeated in the drawer. */
const ACCOUNT_ONLY = ["wallet", "notifications", "reportIssue", "settings"];

describe("drawer holds navigation, my content and expert tools", () => {
  it("trainee drawer", () => {
    const drawer = navMatrixFor("drawer", AccountType.TRAINEE);
    expect(labels(drawer).sort()).toEqual(["About Us", "Book Expert", "Contact Us", "Friends", "Game Plans", "Home", "NQ Community", "Saved Sessions", "Session recordings", "Sessions", "Videos"]);
  });

  it("trainer drawer adds Practice Session and has no Book Expert", () => {
    const drawer = navMatrixFor("drawer", AccountType.TRAINER);
    expect(labels(drawer).sort()).toEqual(["About Us", "Contact Us", "Friends", "Game Plans", "Home", "Insights", "NQ Community", "Practice Session", "Saved Sessions", "Session recordings", "Sessions", "Videos"]);
  });

  it("trainer drawer has no dedicated Reviews entry", () => {
    expect(labels(navMatrixFor("drawer", AccountType.TRAINER))).not.toContain("Reviews");
  });

  it("guest drawer is the minimum", () => {
    const drawer = navMatrixFor("drawer", null, undefined, { guest: true });
    expect(labels(drawer).sort()).toEqual(["About Us", "Book Expert", "Contact Us", "Home"]);
  });

  it.each([AccountType.TRAINEE, AccountType.TRAINER])("%s drawer repeats nothing from Account", (role) => {
    const drawerIds = ids(navMatrixFor("drawer", role));
    for (const id of ACCOUNT_ONLY) expect(drawerIds).not.toContain(id);
  });
});
