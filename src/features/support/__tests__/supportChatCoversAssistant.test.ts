/** The floating assistant sits exactly on the support composer's Send button. */
import { readFileSync } from "fs";
import path from "path";

const source = readFileSync(path.join(__dirname, "../SupportChatScreen.tsx"), "utf8");

it("asks the floating assistant to step aside only while support chat is focused", () => {
  expect(source).toContain("useFocusEffect(");
  expect(source).toContain('setCovered("support-chat", true)');
  expect(source).toContain('setCovered("support-chat", false)');
});
