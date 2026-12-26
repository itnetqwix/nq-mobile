/** The label is already "Face unlock" on Android, so the title must not say "unlock" again. */
import { readdirSync, readFileSync } from "fs";
import path from "path";

const dir = path.join(__dirname, "../locales");

it.each(readdirSync(dir))("%s does not repeat 'unlock' in the app lock title", (file) => {
  const title: string = JSON.parse(readFileSync(path.join(dir, file), "utf8")).settings.appUnlockTitle;
  expect(title).toContain("{{label}}");
  expect(title.replace("{{label}}", "Face unlock").match(/unlock/gi)).toHaveLength(1);
});
