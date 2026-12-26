/**
 * One change event from a code cell. A single digit fills the cell; a paste or autofill arrives as
 * the whole code and is spread over the cells; typing into a filled cell arrives as two characters.
 */
export function applyCodeInput(
  digits: string[],
  index: number,
  raw: string
): { digits: string[]; focus: number } {
  let clean = raw.replace(/\D/g, "");
  const previous = digits[index];
  if (previous && clean.length === 2 && clean.includes(previous)) {
    clean = clean.replace(previous, "");
  }
  const next = [...digits];
  if (clean.length <= 1) {
    next[index] = clean;
    return { digits: next, focus: clean ? Math.min(index + 1, next.length - 1) : index };
  }
  const start = clean.length >= next.length ? 0 : index;
  const chars = clean.slice(0, next.length - start).split("");
  next.splice(start, chars.length, ...chars);
  return { digits: next, focus: Math.min(start + chars.length, next.length - 1) };
}
