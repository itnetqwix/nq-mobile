/** Android centres multiline text unless told otherwise, so a tall box starts mid-way down. */
import { readFileSync } from "fs";
import path from "path";

const source = readFileSync(path.join(__dirname, "../FormField.tsx"), "utf8");

it("starts multiline text at the top on Android and keeps single lines centred", () => {
  expect(source).toContain('{ textAlignVertical: rest.multiline ? "top" : "center" }');
});
