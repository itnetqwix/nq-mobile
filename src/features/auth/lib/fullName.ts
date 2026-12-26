/** Letters of any script, plus the spaces, hyphens, apostrophes and full stops real names carry. */
const FULL_NAME_RE = /^\p{L}[\p{L}\p{M} '’.-]*$/u;

export function isValidFullName(name: string): boolean {
  return FULL_NAME_RE.test(name.trim().normalize("NFC"));
}
