/**
 * Clip-lock padlock — lucide `Lock` / `LockOpen` geometry (ISC) so the
 * live-lesson lock control matches the web meeting UI exactly.
 */

import React from "react";
import Svg, { Path, Rect } from "react-native-svg";

type Props = {
  locked: boolean;
  size?: number;
  color: string;
};

export function LockGlyph({ locked, size = 20, color }: Props) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <Rect x={3} y={11} width={18} height={11} rx={2} ry={2} />
      <Path d={locked ? "M7 11V7a5 5 0 0 1 10 0v4" : "M7 11V7a5 5 0 0 1 9.9-1"} />
    </Svg>
  );
}
