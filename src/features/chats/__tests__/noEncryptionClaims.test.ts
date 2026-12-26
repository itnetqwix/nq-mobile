/**
 * Chat text is stored as plain text (nacl has no random source in the app), so nothing may
 * tell people their messages are encrypted or "private and secure".
 */
import { readdirSync, readFileSync } from "fs";
import path from "path";

const src = path.join(__dirname, "../../..");
const CLAIM = /end-to-end|private and secure|stay encrypted|E2E encrypted|encrypted message|unable to decrypt/i;

function strings(node: unknown, key = ""): Array<[string, string]> {
  if (typeof node === "string") return [[key, node]];
  return Object.entries(node as Record<string, unknown>).flatMap(([k, v]) =>
    strings(v, key ? `${key}.${k}` : k)
  );
}

it("makes no encryption claim in any language", () => {
  const dir = path.join(src, "i18n/locales");
  const found = readdirSync(dir).flatMap((file) =>
    strings(JSON.parse(readFileSync(path.join(dir, file), "utf8")))
      .filter(([, value]) => CLAIM.test(value))
      .map(([key, value]) => `${file} ${key}: ${value}`)
  );
  expect(found).toEqual([]);
});

it.each([
  "features/chats/screens/ChatRoomScreen.tsx",
  "features/chats/hooks/useChatE2E.ts",
  "features/chats/components/GlobalMessageSearchResults.tsx",
  "features/chats/components/GroupMembersSheet.tsx",
  "features/settings/screens/DataExportScreen.tsx",
])("makes none in %s", (file) => {
  const code = readFileSync(path.join(src, file), "utf8");
  expect(code.match(new RegExp(CLAIM, "gi"))).toBeNull();
  expect(code).not.toMatch(/chats\.room\.(e2eEncrypted|notEncrypted)/);
});
