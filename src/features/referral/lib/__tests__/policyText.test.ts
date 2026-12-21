import { policyBlocks } from "../policyText";

describe("policyBlocks", () => {
  it("turns headings, paragraphs and list items into blocks and decodes entities", () => {
    const html = `<p>Hello &ldquo;you&rdquo; &amp; me<br/>line two</p><h2>1. Title</h2><ul><li>One <strong>bold</strong></li><li> </li></ul>`;
    expect(policyBlocks(html)).toEqual([
      { kind: "paragraph", text: "Hello \u201Cyou\u201D & me\nline two" },
      { kind: "heading", text: "1. Title" },
      { kind: "bullet", text: "One bold" },
    ]);
  });

  it("falls back to plain text and never returns markup", () => {
    expect(policyBlocks("just <b>text</b>")).toEqual([{ kind: "paragraph", text: "just text" }]);
    expect(policyBlocks("")).toEqual([]);
  });
});
