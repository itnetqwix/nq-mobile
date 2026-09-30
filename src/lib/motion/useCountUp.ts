import { useEffect, useRef, useState } from "react";
import { useReduceMotion } from "../a11y/useReduceMotion";

/** Eases a displayed number toward `target` from its previous value (first run starts at 0). */
export function useCountUp(target: number, durationMs = 700) {
  const reduceMotion = useReduceMotion();
  const [value, setValue] = useState(target);
  const fromRef = useRef(0);

  useEffect(() => {
    const from = fromRef.current;
    fromRef.current = target;
    if (reduceMotion || from === target) {
      setValue(target);
      return;
    }
    let raf = 0;
    const start = Date.now();
    const tick = () => {
      const t = Math.min(1, (Date.now() - start) / durationMs);
      setValue(from + (target - from) * (1 - (1 - t) ** 3));
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, durationMs, reduceMotion]);

  return value;
}
