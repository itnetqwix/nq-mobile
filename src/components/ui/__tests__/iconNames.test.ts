/** An unmapped icon name draws a blank square; IconName is a plain string, so tsc cannot catch it. */
import { readFileSync } from "fs";
import path from "path";

const map = readFileSync(path.join(__dirname, "../iconMap.ts"), "utf8");

it.each([
  ["bug-outline", "../../../features/feedback/FeedbackSheet.tsx"],
  ["moon", "../ResultPopupHost.tsx"],
])("%s is mapped", (name, user) => {
  expect(readFileSync(path.join(__dirname, user), "utf8")).toContain(`"${name}"`);
  expect(map).toMatch(new RegExp(`^\\s*"?${name}"?:\\s*(?!SquareIcon)\\w+Icon`, "m"));
});
