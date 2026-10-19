jest.mock("../../crypto/chatEncryption", () => ({
  isEncryptedChatContent: (s: string) => typeof s === "string" && s.startsWith("NQENC1:"),
}));
import { formatLastMessagePreview, rawLastMessage } from "../chatPreviewText";

const t = ((k: string) => k) as any;

describe("rawLastMessage", () => {
  it("reads the string the API returns", () => {
    expect(rawLastMessage({ lastMessage: "hello" })).toBe("hello");
  });
  it("still understands the legacy object shape", () => {
    expect(rawLastMessage({ lastMessage: { content: "legacy" } })).toBe("legacy");
  });
  it("is empty when there is no message", () => {
    expect(rawLastMessage({})).toBe("");
    expect(rawLastMessage(null)).toBe("");
  });
});

describe("formatLastMessagePreview", () => {
  it("words the media placeholders", () => {
    expect(formatLastMessagePreview("[image]", t)).toBe("chats.photo");
    expect(formatLastMessagePreview("[voice]", t)).toBe("chats.voiceMessage");
    expect(formatLastMessagePreview("[video]", t)).toBe("chats.video");
  });
  it("never shows E2E ciphertext or the bare marker", () => {
    expect(formatLastMessagePreview("NQENC1:abc==", t)).toBe("chats.encryptedMessagePreview");
    expect(formatLastMessagePreview("NQENC1:", t)).toBe("chats.encryptedMessagePreview");
  });
  it("passes plain text through", () => {
    expect(formatLastMessagePreview("  see you at 5 ", t)).toBe("see you at 5");
  });
});
