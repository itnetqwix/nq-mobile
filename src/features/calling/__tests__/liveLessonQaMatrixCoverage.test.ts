import { LIVE_LESSON_QA_MATRIX } from "../liveLessonQaMatrix";
import {
  LIVE_LESSON_QA_STATUS,
  qaRowsPendingDevicePass,
} from "../liveLessonQaMatrixStatus";
import {
  DEVICE_GEO_PRIORITY_CELLS,
  DEVICE_GEO_SMOKES,
} from "../liveLessonDeviceGeoMatrix";

describe("live lesson QA matrix coverage map", () => {
  it("maps all 28 scenarios to a status row", () => {
    expect(LIVE_LESSON_QA_STATUS).toHaveLength(28);
    const matrixIds = LIVE_LESSON_QA_MATRIX.map((r) => r.id).sort((a, b) => a - b);
    const statusIds = LIVE_LESSON_QA_STATUS.map((r) => r.id).sort((a, b) => a - b);
    expect(statusIds).toEqual(matrixIds);
  });

  it("documents mobile and backend touchpoints for every scenario", () => {
    for (const row of LIVE_LESSON_QA_STATUS) {
      expect(row.mobile.trim().length).toBeGreaterThan(5);
      expect(row.backend.trim().length).toBeGreaterThan(2);
    }
  });

  it("lists remaining device-only scenarios for the last-phase checklist", () => {
    const pending = qaRowsPendingDevicePass();
    expect(pending.length).toBeGreaterThan(0);
    expect(pending.map((r) => r.id)).toContain(1);
    expect(pending.map((r) => r.id)).toContain(21);
    expect(pending.map((r) => r.id)).not.toContain(4);
    expect(pending.map((r) => r.id)).not.toContain(26);
  });

  it("device×geo smokes point at existing QA rows", () => {
    const ids = new Set(LIVE_LESSON_QA_MATRIX.map((r) => r.id));
    expect(DEVICE_GEO_PRIORITY_CELLS).toHaveLength(4);
    expect(DEVICE_GEO_SMOKES.map((s) => s.qa)).toEqual([15, 21, 20, 1, 4]);
    for (const s of DEVICE_GEO_SMOKES) {
      expect(ids.has(s.qa)).toBe(true);
    }
  });
});
