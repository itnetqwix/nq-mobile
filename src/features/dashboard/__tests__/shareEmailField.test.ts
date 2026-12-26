/** The upload screen asks for one email address, so the field is one line. */
import { readFileSync } from "fs";
import path from "path";

const source = readFileSync(
  path.join(__dirname, "../components/locker/ClipUploadModal.tsx"),
  "utf8"
);

it("is a single-line field", () => {
  const field = source.match(/<TextInput[^<]*?keyboardType="email-address"[\s\S]*?\/>/)?.[0];
  expect(field).toBeDefined();
  expect(field).not.toContain("multiline");
  expect(field).not.toContain("styles.emailInput");
});
