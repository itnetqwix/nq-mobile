/**
 * Android ignores "pageSheet" and draws the modal under the status bar, so every
 * such modal has to pad its own top.
 */
import { readdirSync, readFileSync, statSync } from "fs";
import path from "path";

const root = path.join(__dirname, "../../..");

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) return name === "__tests__" ? [] : sources(full);
    return full.endsWith(".tsx") ? [full] : [];
  });
}

it("pads the top of every modal that asks for a page sheet", () => {
  const unpadded = sources(root).filter((file) => {
    const text = readFileSync(file, "utf8");
    // <Modal> itself; the shared KeyboardFormModal pads for its callers.
    if (!/<Modal\b[^>]*presentationStyle="pageSheet"/.test(text)) return false;
    return !/pageSheetPaddingTop\(|insets\.top/.test(text);
  });
  expect(unpadded.map((file) => path.relative(root, file))).toEqual([]);
});
