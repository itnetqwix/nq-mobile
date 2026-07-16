import { getRoleTerm } from "./terminology";

const MEDIA_REPLACEMENTS: Array<[RegExp, (match: string) => string]> = [
  [
    /\bClips\b/g,
    () => "Videos",
  ],
  [
    /\bClip\b/g,
    () => "Video",
  ],
  [
    /\bclips\b/g,
    () => "videos",
  ],
  [
    /\bclip\b/g,
    () => "video",
  ],
  // Possessive patterns commonly used in the app copy
  [
    /\bclip-picker\b/gi,
    (m) => (m[0] === "C" ? "Video picker" : "video picker"),
  ],
];

/**
 * Global copy normalization: app uses "video(s)" in user-facing text.
 *
 * ponytail: simple regex rewrite at the translation boundary; update patterns
 * here instead of chasing one-off UI strings across the app.
 */
export function replaceLegacyClipTerms(text: string): string {
  if (!text) return text;
  let out = text;
  for (const [pattern, to] of MEDIA_REPLACEMENTS) {
    out = out.replace(pattern, to);
  }
  // If we ever interpolate role nouns into clip/video sentences, keep them aligned.
  // Example: "Expert shared clips" → "Expert shared videos".
  // (No-op today, but safe: ensures we don't accidentally reintroduce legacy nouns.)
  out = out.replace(/\byour coach\b/gi, `your ${getRoleTerm("trainer")}`);
  return out;
}

