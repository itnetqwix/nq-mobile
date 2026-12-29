/**
 * Without `keyboardShouldPersistTaps`, the first tap on a button or row in a
 * list only closes the keyboard, so the user has to tap twice.
 */
import { readdirSync, readFileSync, statSync } from "fs";
import path from "path";

const root = path.join(__dirname, "../../..");
/** A list element with any type argument; `useRef<FlatList<…>>` is not one. */
const LIST = /(?<!useRef)<(?:Animated\.|BottomSheet)?(?:ScrollView|FlatList|FlashList|SectionList)\b(?:<[^>]*>)?/g;

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) return name === "__tests__" || name === "dev" ? [] : sources(full);
    return full.endsWith(".tsx") ? [full] : [];
  });
}

/** Text of the opening tag that starts at `from`. */
function openingTag(text: string, from: number): string {
  let depth = 0;
  for (let i = from; i < text.length; i++) {
    if (text[i] === "{") depth++;
    else if (text[i] === "}") depth--;
    else if (text[i] === ">" && depth === 0 && text[i - 1] !== "=") return text.slice(from, i);
  }
  return text.slice(from);
}

it("lets the first tap through on every list of a screen with a text field", () => {
  const swallowing: string[] = [];
  for (const file of sources(root)) {
    const text = readFileSync(file, "utf8");
    if (!/<TextInput|<FormField|<SearchBar/.test(text)) continue;
    for (const match of text.matchAll(LIST)) {
      const tag = openingTag(text, match.index + match[0].length);
      if (/keyboardShouldPersistTaps|\bhorizontal\b/.test(tag)) continue;
      swallowing.push(`${path.relative(root, file)}:${text.slice(0, match.index).split("\n").length}`);
    }
  }
  expect(swallowing).toEqual([]);
});
