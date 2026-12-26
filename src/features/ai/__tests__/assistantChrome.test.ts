/** The assistant's header is navy, so the phone's status icons must be light on it. */
import { readFileSync } from "fs";
import path from "path";

const source = readFileSync(path.join(__dirname, "../AIAssistantScreen.tsx"), "utf8");

it("uses light status icons on the full-screen assistant only", () => {
  expect(source).toContain('{variant === "stack" ? <StatusBar style="light" /> : null}');
});

it("leaves space under the composer controls", () => {
  expect(source.match(/inputBar: \{[^}]*\}/)?.[0]).toContain("paddingBottom: 8");
});
