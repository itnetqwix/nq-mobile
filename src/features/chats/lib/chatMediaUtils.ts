import { getS3ImageUrl } from "../../../lib/imageUtils";
import { getClipPlaybackUrl } from "../../../lib/clipMediaUrl";
import {
  dataCdnUrl,
  mediaCdnHostname,
  rewriteMediaUrlToConfiguredEnv,
} from "../../../config/mediaBases";
import { isGamePlanMeta } from "../../sessions/lib/gamePlanChatMeta";

export type ChatMediaKind = "image" | "video";

export type ChatMediaItem = {
  id: string;
  uri: string;
  type: ChatMediaKind;
  createdAt: string;
};

const VIDEO_EXT = /\.(mp4|mov|m4v|webm|quicktime)(\?|$)/i;
const IMAGE_EXT = /\.(jpg|jpeg|png|gif|webp|heic)(\?|$)/i;
const MONGO_ID = /^[a-f0-9]{24}$/i;
const CHAT_MEDIA_PREFIX = "chat-media/";

/** Extract S3/CDN object key from a stored chat media URL or key fragment. */
export function chatMediaObjectKey(mediaUrl?: string | null): string | null {
  if (!mediaUrl) return null;
  const raw = String(mediaUrl).trim();
  if (!raw) return null;
  if (raw.startsWith(CHAT_MEDIA_PREFIX)) return raw.split("?")[0] ?? null;
  const idx = raw.indexOf(CHAT_MEDIA_PREFIX);
  if (idx < 0) return null;
  return raw.slice(idx).split("?")[0] || null;
}

/** Normalize chat media URLs to the configured CDN (S3 bucket GETs are often private). */
export function resolveChatMediaUri(mediaUrl?: string | null): string | null {
  if (!mediaUrl) return null;
  const raw = String(mediaUrl).trim();
  if (!raw) return null;

  const chatKey = chatMediaObjectKey(raw);
  if (chatKey) {
    return dataCdnUrl(chatKey);
  }

  if (raw.startsWith("http://") || raw.startsWith("https://") || raw.startsWith("file://")) {
    return rewriteMediaUrlToConfiguredEnv(raw);
  }
  if (MONGO_ID.test(raw)) {
    return dataCdnUrl(`clips/${raw}`);
  }
  const cdnHost = mediaCdnHostname();
  if (raw.startsWith(`${cdnHost}/`) || raw.startsWith("data.netqwix.com/") || raw.startsWith("data-staging.netqwix.com/")) {
    return rewriteMediaUrlToConfiguredEnv(
      raw.startsWith("http") ? raw : `https://${raw.replace(/^\/+/, "")}`
    );
  }
  if (raw.startsWith("/")) {
    return dataCdnUrl(raw);
  }
  const s3 = getS3ImageUrl(raw);
  if (s3) return s3;
  return getClipPlaybackUrl({ _id: raw, file_name: raw }) || null;
}

/** Normalize chat `type` + URL into image vs video (handles legacy `clip` messages). */
export function inferChatMediaKind(
  type: string,
  mediaUrl?: string | null
): ChatMediaKind | null {
  const t = String(type ?? "").toLowerCase();
  if (t === "image") return "image";
  if (t === "video" || t === "clip") return "video";
  if (!mediaUrl) return null;
  const url = mediaUrl.toLowerCase();
  if (VIDEO_EXT.test(url)) return "video";
  if (IMAGE_EXT.test(url)) return "image";
  if (MONGO_ID.test(mediaUrl)) return "video";
  return null;
}

export function buildChatMediaList(
  messages: Array<{ _id: string; type: string; mediaUrl?: string | null; createdAt: string }>
): ChatMediaItem[] {
  return messages
    .map((m) => {
      const kind = inferChatMediaKind(m.type, m.mediaUrl);
      if (!kind || !m.mediaUrl) return null;
      const uri = resolveChatMediaUri(m.mediaUrl);
      if (!uri) return null;
      return {
        id: m._id,
        uri,
        type: kind,
        createdAt: m.createdAt,
      };
    })
    .filter((x): x is ChatMediaItem => x != null);
}

export type ChatSharedItemKind = "image" | "video" | "file" | "game_plan";

export type ChatSharedItem = {
  id: string;
  kind: ChatSharedItemKind;
  createdAt: string;
  uri?: string;
  title?: string;
  sessionId?: string;
};

type SharedMessageRow = {
  _id: string;
  type: string;
  content?: string;
  mediaUrl?: string | null;
  createdAt: string;
  meta?: Record<string, unknown> | null;
};

/** Photos, videos, PDF/file shares, and game plan system cards for the profile Media tab. */
export function buildChatSharedMediaList(messages: SharedMessageRow[]): ChatSharedItem[] {
  const items: ChatSharedItem[] = [];
  for (const m of messages) {
    const mediaKind = inferChatMediaKind(m.type, m.mediaUrl);
    if (mediaKind && m.mediaUrl) {
      const uri = resolveChatMediaUri(m.mediaUrl);
      if (uri) {
        items.push({
          id: m._id,
          kind: mediaKind,
          createdAt: m.createdAt,
          uri,
        });
        continue;
      }
    }
    if (m.type === "file" && m.mediaUrl) {
      const uri = resolveChatMediaUri(m.mediaUrl);
      if (uri) {
        items.push({
          id: m._id,
          kind: "file",
          createdAt: m.createdAt,
          uri,
          title: m.content?.trim() || undefined,
        });
        continue;
      }
    }
    if (m.type === "system" && isGamePlanMeta(m.meta)) {
      items.push({
        id: m._id,
        kind: "game_plan",
        createdAt: m.createdAt,
        sessionId: m.meta.sessionId,
        title: m.meta.title?.trim() || "Game plan",
      });
    }
  }
  return items.sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );
}
