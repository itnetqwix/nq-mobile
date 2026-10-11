/**
 * Every Icon `name` used in the app must exist in iconMap (Hugeicons).
 * Prevents broken/fallback glyphs when icons are selected/active.
 */
import fs from "fs";
import path from "path";

import { ICON_MAP } from "../../../components/ui/iconMap";
import { EraserIcon } from "@hugeicons/core-free-icons";

const SRC_ROOT = path.join(__dirname, "../../..");

function walk(dir: string, out: string[] = []): string[] {
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    if (ent.name === "node_modules" || ent.name === "__tests__") continue;
    const p = path.join(dir, ent.name);
    if (ent.isDirectory()) walk(p, out);
    else if (ent.name.endsWith(".tsx")) out.push(p);
  }
  return out;
}

function collectIconNames(src: string): string[] {
  const names = new Set<string>();
  for (const block of src.matchAll(/<Icon[\s\S]*?(?:\/>|<\/Icon>)/g)) {
    const tag = block[0];
    const direct = tag.match(/name="([^"]+)"/);
    if (direct) {
      names.add(direct[1]);
      continue;
    }
    const expr = tag.match(/name=\{([\s\S]+?)\}/);
    if (!expr) continue;
    for (const lit of expr[1].matchAll(/"([a-z][a-z0-9-]*)"/g)) {
      const raw = lit[1];
      const idx = lit.index ?? 0;
      const before = expr[1].slice(Math.max(0, idx - 12), idx);
      if (/===\s*$/.test(before)) continue;
      names.add(raw);
    }
  }
  // Wrappers that pass through to <Icon name={icon} /> (ShareAction, ListRow, etc.)
  for (const m of src.matchAll(/\b(?:icon|leftIcon|rightIcon|leadingIcon)=["']([a-z][a-z0-9-]*)["']/g)) {
    names.add(m[1]);
  }
  return [...names];
}

describe("meeting icon map coverage", () => {
  it("maps all static Icon names used in src/", () => {
    const files = walk(SRC_ROOT);
    const missing = new Map<string, string[]>();

    for (const file of files) {
      const rel = path.relative(SRC_ROOT, file);
      const src = fs.readFileSync(file, "utf8");
      if (!src.includes("<Icon")) continue;
      for (const name of collectIconNames(src)) {
        if (!(name in ICON_MAP)) {
          const list = missing.get(name) ?? [];
          list.push(rel);
          missing.set(name, list);
        }
      }
    }

    if (missing.size > 0) {
      const detail = [...missing.entries()]
        .map(([name, paths]) => `${name}: ${paths.slice(0, 2).join(", ")}`)
        .join("\n");
      throw new Error(`Unmapped Icon names:\n${detail}`);
    }
  });

  it("uses web-parity glyphs for core meeting controls", () => {
    expect(ICON_MAP["mic-off"]).toBeDefined();
    expect(ICON_MAP["videocam-off"]).toBeDefined();
    expect(ICON_MAP["camera-reverse-outline"]).toBeDefined();
    expect(ICON_MAP.clapperboard).toBeDefined();
    expect(ICON_MAP.eraser).toBeDefined();
    expect(ICON_MAP.eraser).toBe(EraserIcon);
    expect(ICON_MAP.cellular).toBeDefined();
    expect(ICON_MAP.checkbox).toBeDefined();
    expect(ICON_MAP["trophy-outline"]).toBeDefined();
    expect(ICON_MAP["circle-outline"]).toBeDefined();
    expect(ICON_MAP.minus).toBeDefined();
  });
});
