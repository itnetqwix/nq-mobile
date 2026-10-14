export type TextSegment = { text: string; url?: string };

const URL_RE = /((?:https?:\/\/|www\.)[^\s<>"']+)/gi;
/** Punctuation that usually ends a sentence rather than the URL. */
const TRAILING_RE = /[.,;:!?)\]}'"]+$/;

/** Splits plain text into plain and link segments so bubbles can make URLs tappable. */
export function linkify(text: string): TextSegment[] {
  if (!text) return [{ text: "" }];
  const out: TextSegment[] = [];
  let last = 0;
  for (const match of text.matchAll(URL_RE)) {
    const start = match.index ?? 0;
    let raw = match[0];
    const trail = raw.match(TRAILING_RE)?.[0] ?? "";
    if (trail) raw = raw.slice(0, raw.length - trail.length);
    if (!raw) continue;
    if (start > last) out.push({ text: text.slice(last, start) });
    out.push({ text: raw, url: /^https?:\/\//i.test(raw) ? raw : `https://${raw}` });
    last = start + raw.length;
  }
  if (last < text.length) out.push({ text: text.slice(last) });
  return out.length ? out : [{ text }];
}
