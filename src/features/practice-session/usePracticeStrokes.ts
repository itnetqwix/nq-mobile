/**
 * Local stroke buffer for Practice Session (no socket — solo rehearsal).
 */

import { useCallback, useState } from "react";

import type { AnnotationStroke } from "../calling/annotation";

const MAX_STROKES = 400;

export function usePracticeStrokes() {
  const [strokes, setStrokes] = useState<AnnotationStroke[]>([]);

  const pushStroke = useCallback((stroke: AnnotationStroke) => {
    setStrokes((prev) => {
      const next = [...prev, stroke];
      return next.length > MAX_STROKES ? next.slice(-MAX_STROKES) : next;
    });
  }, []);

  const undo = useCallback(() => {
    setStrokes((prev) => prev.slice(0, -1));
  }, []);

  const clear = useCallback(() => {
    setStrokes([]);
  }, []);

  return {
    strokes,
    pushStroke,
    undo,
    clear,
    canUndo: strokes.length > 0,
  };
}
