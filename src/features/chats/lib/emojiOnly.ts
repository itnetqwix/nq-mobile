let emojiRe: RegExp | null | undefined;

function getEmojiRe(): RegExp | null {
  if (emojiRe !== undefined) return emojiRe;
  try {
    // 1-3 pictographic emoji (with optional variation selectors / ZWJ / skin tones), nothing else.
    const one =
      "\\p{Extended_Pictographic}(?:\\uFE0F|[\\u{1F3FB}-\\u{1F3FF}])?" +
      "(?:\\u200D\\p{Extended_Pictographic}(?:\\uFE0F|[\\u{1F3FB}-\\u{1F3FF}])?)*";
    emojiRe = new RegExp(`^(?:${one}\\s*){1,3}$`, "u");
  } catch {
    emojiRe = null;
  }
  return emojiRe;
}

/** True when the text is just 1-3 emoji — rendered large, WhatsApp style. */
export function isEmojiOnly(text: string | null | undefined): boolean {
  const t = (text ?? "").trim();
  if (!t || t.length > 24) return false;
  return getEmojiRe()?.test(t) ?? false;
}
