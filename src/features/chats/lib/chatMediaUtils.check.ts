import { chatMediaObjectKey, resolveChatMediaUri } from "./chatMediaUtils";

const s3Url =
  "https://netqwix-staging.s3.us-east-2.amazonaws.com/chat-media/abc/123-photo.jpg";
const cdnUrl = "https://data.netqwix.com/chat-media/abc/123-photo.jpg";

if (chatMediaObjectKey(s3Url) !== "chat-media/abc/123-photo.jpg") {
  throw new Error("chatMediaObjectKey failed for S3 URL");
}
if (chatMediaObjectKey(cdnUrl) !== "chat-media/abc/123-photo.jpg") {
  throw new Error("chatMediaObjectKey failed for CDN URL");
}

const resolved = resolveChatMediaUri(s3Url);
if (!resolved || !resolved.includes("/chat-media/abc/123-photo.jpg")) {
  throw new Error(`resolveChatMediaUri should map to CDN, got ${resolved}`);
}
if (resolved.startsWith("https://netqwix-staging.s3.")) {
  throw new Error("resolveChatMediaUri must not return private S3 URL");
}

if (resolveChatMediaUri("file:///local/pending.jpg") !== "file:///local/pending.jpg") {
  throw new Error("local file URIs should pass through");
}

console.log("chatMediaUtils.check.ts ok");
