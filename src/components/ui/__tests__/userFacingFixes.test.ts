/** Checks on screens too large to render here. */
import { readFileSync } from "fs";
import path from "path";

const features = path.join(__dirname, "../../../features");
const read = (file: string) => readFileSync(path.join(features, file), "utf8");

/** Text of each `<Modal …>` opening tag. */
function modalTags(text: string): string[] {
  return [...text.matchAll(/<Modal\b/g)].map((match) => {
    let depth = 0;
    let i = match.index;
    for (; i < text.length; i++) {
      if (text[i] === "{") depth++;
      else if (text[i] === "}") depth--;
      else if (text[i] === ">" && depth === 0 && text[i - 1] !== "=") break;
    }
    return text.slice(match.index, i);
  });
}

it.each([
  "calling/components/SessionGamePlanModal.tsx",
  "calling/components/ReportImageCropModal.tsx",
  "chats/components/GroupMembersSheet.tsx",
])("%s answers the Android back button on every modal", (file) => {
  const tags = modalTags(read(file));
  expect(tags.length).toBeGreaterThan(0);
  expect(tags.filter((tag) => !tag.includes("onRequestClose="))).toEqual([]);
});

it("the game plan's back button does what its close button does, and nothing while saving", () => {
  const [tag] = modalTags(read("calling/components/SessionGamePlanModal.tsx"));
  expect(tag).toContain("if (saving) return;");
  expect(tag).toContain("postCallFlow ? handleDiscard() : handleClose()");
});

it("does not tell Experts about an 'environment'", () => {
  expect(read("wallet/components/TrainerWithdrawSection.tsx")).not.toContain("this environment");
});

test("the booking card option does not name Google Pay on iPhone", () => {
  const picker = read("wallet/components/WalletPayMethodPicker.tsx");
  expect(picker).toMatch(/Platform\.OS === "ios"\s*\?\s*"Debit, credit, and Apple Pay"/);
});
