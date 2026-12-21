export type PolicyBlock = { kind: "heading" | "paragraph" | "bullet"; text: string };

const ENTITIES: Record<string, string> = {
  "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&#39;": "'", "&nbsp;": " ",
  "&ldquo;": "\u201C", "&rdquo;": "\u201D", "&lsquo;": "\u2018", "&rsquo;": "\u2019", "&mdash;": "\u2014", "&ndash;": "\u2013",
};

function decode(s: string): string {
  return s.replace(/&[a-z#0-9]+;/gi, (m) => ENTITIES[m.toLowerCase()] ?? m);
}

/**
 * Turns the admin-edited policy HTML into simple blocks so the app can show it in a plain
 * ScrollView (reliable scroll-to-end tracking) with no web view. Tags we do not know are dropped.
 */
export function policyBlocks(html: string): PolicyBlock[] {
  const out: PolicyBlock[] = [];
  const re = /<(h[1-4]|p|li)\b[^>]*>([\s\S]*?)<\/\1>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html))) {
    const tag = m[1].toLowerCase();
    const text = decode(m[2].replace(/<br\s*\/?>/gi, "\n").replace(/<[^>]+>/g, "")).replace(/[ \t]+/g, " ").replace(/\n\s+/g, "\n").trim();
    if (!text) continue;
    out.push({ kind: tag === "li" ? "bullet" : tag === "p" ? "paragraph" : "heading", text });
  }
  if (out.length === 0) {
    const text = decode(html.replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
    if (text) out.push({ kind: "paragraph", text });
  }
  return out;
}
