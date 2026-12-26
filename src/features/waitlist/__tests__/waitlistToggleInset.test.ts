/** The waitlist button sits between profile cards, so it is inset like them. */
import { readFileSync } from "fs";
import path from "path";

const source = readFileSync(path.join(__dirname, "../WaitlistToggle.tsx"), "utf8");

it("has the same side margin as the profile cards", () => {
  expect(source).toContain("style={{ marginTop: 12, marginHorizontal: space.md }}");
});
