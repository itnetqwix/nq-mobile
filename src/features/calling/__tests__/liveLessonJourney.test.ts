/**
 * Full live-lesson journey structural suite (online → book/mails → join → post).
 * Complements liveLessonQaMatrix (in-call device scenarios).
 */
import fs from "fs";
import path from "path";
import {
  LIVE_LESSON_JOURNEY_IDS,
  LIVE_LESSON_MOBILE_WIRES,
} from "../liveLessonJourney";
import { LIVE_LESSON_QA_MATRIX } from "../liveLessonQaMatrix";

const root = path.join(__dirname, "../../../..");

function read(rel: string): string {
  const abs = path.join(root, rel);
  if (!fs.existsSync(abs)) {
    throw new Error(`missing ${rel}`);
  }
  return fs.readFileSync(abs, "utf8");
}

describe("live lesson journey (instant + scheduled funnel)", () => {
  it("wires every shared journey id", () => {
    const wired = new Set(LIVE_LESSON_MOBILE_WIRES.map((w) => w.id));
    for (const id of LIVE_LESSON_JOURNEY_IDS) {
      expect(wired.has(id)).toBe(true);
    }
    expect(LIVE_LESSON_MOBILE_WIRES).toHaveLength(LIVE_LESSON_JOURNEY_IDS.length);
  });

  it("proves file tokens for each journey step", () => {
    for (const wire of LIVE_LESSON_MOBILE_WIRES) {
      const hay = wire.files.map((f) => read(f)).join("\n");
      for (const token of wire.must) {
        if (typeof token === "string") {
          expect(hay).toContain(token);
        } else {
          expect(hay).toMatch(token);
        }
      }
    }
  });

  it("keeps device in-call matrix (26 scenarios) alongside journey", () => {
    expect(LIVE_LESSON_QA_MATRIX.length).toBeGreaterThanOrEqual(26);
  });

  it("api surface covers online, instant, scheduled, extension", () => {
    const routes = read("src/config/apiRoutes.ts");
    for (const p of [
      "online-availability",
      "book-instant-meeting",
      "book-session",
      "hold-scheduled-slot",
      "instant-lesson/accept",
      "session-extension",
      "scheduled-meetings",
    ]) {
      expect(routes).toContain(p);
    }
  });
});
