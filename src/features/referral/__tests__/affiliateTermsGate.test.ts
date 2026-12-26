/**
 * Android can drop the last throttled onScroll event, and a swipe at the bottom sends no new one.
 * The terms gate then stayed just under its threshold with the checkbox disabled.
 */
import { readFileSync } from "fs";
import path from "path";

const source = readFileSync(path.join(__dirname, "../AffiliateApplyFlow.tsx"), "utf8");

it.each(["onScrollEndDrag", "onMomentumScrollEnd"])("re-reads the position on %s", (event) => {
  expect(source).toContain(`${event}={onScroll}`);
});

it("pads the terms content, not the scroll box, so the last line is not clipped", () => {
  expect(source).toContain("contentContainerStyle={styles.policyContent}");
  expect(source.match(/policyBox: \{[^}]*\}/)?.[0]).not.toContain("padding");
});

it("gives both buttons of a row the same width", () => {
  expect(source.match(/<Button style=\{styles\.rowButton\}/g)).toHaveLength(4);
  expect(source).toContain("rowButton: { flex: 1 },");
});
