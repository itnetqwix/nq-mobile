import type { ReportScreenshotItem } from "./reportDataUtils";
import {
  formatGamePlanFooterRows,
  formatGamePlanMasthead,
  type GamePlanSessionMetaInput,
} from "./gamePlanSessionMeta";
import { colorsLight } from "../../theme/colors";

/** Fixed light-theme tokens for print/PDF output. */
const PDF = {
  bodyText: colorsLight.text,
  headingText: colorsLight.text,
  brand: colorsLight.brand,
  mutedText: colorsLight.textSecondary,
  subtleText: colorsLight.textMuted,
  placeholderBg: colorsLight.surface,
  placeholderText: colorsLight.textMuted,
  rule: "rgba(13, 59, 140, 0.18)",
  pageBg: "#ffffff",
  metaCardBg: "#f7f8fa",
} as const;

const FRAMES_PER_PAGE = 2;

function esc(s: string): string {
  return String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

function chunkFrames<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    out.push(items.slice(i, i + size));
  }
  return out;
}

/** First page = 1 frame; later pages = 2 each (matches backend stitch). */
function chunkGamePlanFramePages<T>(items: T[]): T[][] {
  if (items.length === 0) return [];
  return [[items[0]], ...chunkFrames(items.slice(1), FRAMES_PER_PAGE)];
}

export type GamePlanPdfMeta = GamePlanSessionMetaInput & {
  trainerName?: string;
  trainerAbout?: string;
  /** Optional specialty / category line under the coach name. */
  trainerSpecialty?: string;
  /** Inline data URL for the trainer profile photo on the expert page. */
  trainerImageDataUrl?: string | null;
  traineeName?: string;
  logoDataUrl?: string | null;
  /** Optional purpose line (defaults from plan notes / session kind). */
  purpose?: string | null;
};

function logoImg(meta: GamePlanPdfMeta | undefined, cls: string): string {
  if (meta?.logoDataUrl) {
    return `<img class="${cls}" src="${meta.logoDataUrl}" alt="NetQwix" />`;
  }
  // Last-resort only — callers should always pass logoDataUrl from getNetQwixLogoDataUrl().
  return `<img class="${cls}" alt="NetQwix" src="" style="display:none" /><span class="brandFallback" aria-hidden="true">NETQWIX</span>`;
}

function frameInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "NQ";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ""}${parts[1][0] ?? ""}`.toUpperCase();
}

/** Legacy vertical dual stacks only — new captures are already side-by-side. */
function isStackedDualScreenshotAspect(width: number, height: number): boolean {
  // Keep in sync with screenshotLayout.isStackedDualScreenshotAspect.
  if (!(width > 0) || !(height > 0) || width >= height) return false;
  return false;
}

function peekDataUrlRasterSize(
  dataUrl: string
): { width: number; height: number } | null {
  const match =
    /^data:image\/(png|jpe?g);base64,([A-Za-z0-9+/=\s]+)$/i.exec(
      dataUrl.trim()
    );
  if (!match) return null;
  const mime = match[1].toLowerCase();
  const b64 = match[2].replace(/\s/g, "");
  try {
    const binary = atob(b64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
    if (mime === "png") {
      if (bytes.length < 24) return null;
      const width =
        (bytes[16] << 24) | (bytes[17] << 16) | (bytes[18] << 8) | bytes[19];
      const height =
        (bytes[20] << 24) | (bytes[21] << 16) | (bytes[22] << 8) | bytes[23];
      return { width, height };
    }
    let i = 2;
    while (i < bytes.length - 8) {
      if (bytes[i] !== 0xff) {
        i += 1;
        continue;
      }
      const marker = bytes[i + 1];
      if (marker === 0xd8 || marker === 0xd9) {
        i += 2;
        continue;
      }
      const len = (bytes[i + 2] << 8) | bytes[i + 3];
      if (
        marker >= 0xc0 &&
        marker <= 0xcf &&
        marker !== 0xc4 &&
        marker !== 0xc8 &&
        marker !== 0xcc
      ) {
        const height = (bytes[i + 5] << 8) | bytes[i + 6];
        const width = (bytes[i + 7] << 8) | bytes[i + 8];
        return { width, height };
      }
      i += 2 + len;
    }
  } catch {
    return null;
  }
  return null;
}

function isStackedDualSrc(src: string | null): boolean {
  if (!src?.startsWith("data:image/")) return false;
  const dims = peekDataUrlRasterSize(src);
  return dims
    ? isStackedDualScreenshotAspect(dims.width, dims.height)
    : false;
}

function paneTag(letter: string): string {
  return `<span class="paneTag" aria-hidden="true">${letter}</span>`;
}

function frameImageBlockHtml(src: string | null, index: number): string {
  if (!src) return `<div class="framePlaceholder">Image unavailable</div>`;
  if (isStackedDualSrc(src)) {
    return `<div class="frameDualPair" aria-label="Figure ${index + 1} comparison">
      <div class="frameDualPane frameDualPane--top">${paneTag("A")}<img src="${src}" alt="" /></div>
      <div class="frameDualPane frameDualPane--bot">${paneTag("B")}<img src="${src}" alt="" /></div>
    </div>`;
  }
  return `<img class="frameSideImg" src="${src}" alt="Figure ${index + 1}" />`;
}

/**
 * GAME PLAN PDF skeleton (live + practice):
 * 1) Cover — logo + title + people/purpose up top; date/duration/session ID in footer
 * 2) Screenshots — page 1 = single large frame; later pages = 2 stacked frames
 * 3) Expert page — trainer photo + name + bio
 * Matches backend stitch in gamePlanPdfStitchService.
 */
export function buildGamePlanPdfHtml(
  imgDataUrls: Array<string | null>,
  planTitle: string,
  planNotes: string,
  items: ReportScreenshotItem[],
  meta?: GamePlanPdfMeta
): string {
  const sessionNotes = planNotes.trim();
  const purpose =
    meta?.purpose?.trim() ||
    sessionNotes ||
    (meta?.sessionKindLabel?.trim()
      ? `Created for ${meta.sessionKindLabel.trim().toLowerCase()}.`
      : "Session game plan with annotated frames.");
  const frameCount = Math.max(imgDataUrls.length, items.length);
  const createdBy = meta?.trainerName?.trim() || "Expert";
  const traineeName = meta?.traineeName?.trim() || "Enthusiast";
  const masthead = formatGamePlanMasthead({
    ...(meta ?? {}),
    traineeName,
  });
  const expertAbout = meta?.trainerAbout?.trim() ?? "";
  const expertSpecialty = meta?.trainerSpecialty?.trim() ?? "";
  const trainerPhoto = meta?.trainerImageDataUrl?.trim() || "";
  const coverLogo = logoImg(meta, "coverLogo");
  const smallLogo = logoImg(meta, "pageLogo");

  const footerRows = formatGamePlanFooterRows({
    ...(meta ?? {}),
    generatedAt: meta?.generatedAt ?? new Date(),
    generatedTimeZone:
      meta?.generatedTimeZone ||
      Intl.DateTimeFormat().resolvedOptions().timeZone,
  }).filter((r) =>
    /^(Created|Session ID|Date|Time|Duration|Enthusiast time|Expert time|Published|Updated|Status)$/i.test(
      r.label
    )
  );

  // Cover meta (Expert/Enthusiast/Lesson/Frames) removed — matches backend stitch.
  const coverNotesHtml =
    sessionNotes && sessionNotes !== purpose
      ? `<p class="coverNotes"><strong>Plan notes</strong><br/>${esc(sessionNotes)}</p>`
      : "";

  const footerMetaRows = footerRows
    .map(
      (row) =>
        `<div class="metaRow"><span class="metaLabel">${esc(row.label)}</span><span class="metaValue">${esc(row.value)}</span></div>`
    )
    .join("\n");

  const frameEntries = Array.from({ length: frameCount }, (_, i) => ({
    index: i,
    src: imgDataUrls[i] ?? null,
    item: items[i],
  }));

  const pageWatermark = meta?.logoDataUrl
    ? `<img class="pageWatermark" src="${meta.logoDataUrl}" alt="" aria-hidden="true" />`
    : `<span class="pageWatermarkText" aria-hidden="true">NETQWIX</span>`;

  const framePages = chunkGamePlanFramePages(frameEntries)
    .map((pair, pageIndex) => {
      const singleHero = pageIndex === 0;
      const first = pair[0]?.index ?? 0;
      const last = pair[pair.length - 1]?.index ?? first;
      const rangeLabel =
        first === last
          ? `Frame ${first + 1} of ${frameCount}`
          : `Frames ${first + 1}–${last + 1} of ${frameCount}`;

      const rows = pair
        .map(({ index, src, item }) => {
          const customTitle = item?.title?.trim() ?? "";
          const showTitle =
            customTitle &&
            customTitle.toLowerCase() !== `frame ${index + 1}`;
          const caption = showTitle ? customTitle : `Figure ${index + 1}`;
          const frameDesc = item?.description?.trim() ?? "";
          const imageBlock = frameImageBlockHtml(src, index);
          return `
        <article class="frameRow${singleHero ? " frameRow--hero" : ""}">
          <div class="frameImgCol">${imageBlock}</div>
          <div class="frameTextCol">
            <p class="figCaption">
              <span class="figBadge">${index + 1}</span>
              <span class="figTitle">${esc(caption)}</span>
            </p>
            ${
              frameDesc
                ? `<p class="frameRowNotes">${esc(frameDesc)}</p>`
                : `<p class="frameRowNotesMuted">No description for this frame.</p>`
            }
          </div>
        </article>`;
        })
        .join("\n");

      return `
      <section class="framesPage${pageIndex === 0 ? " framesPageFirst" : ""}${singleHero ? " framesPage--hero" : ""}">
        ${pageWatermark}
        <header class="framePageHeader">
          <div class="framePageHeaderText">
            <p class="framePageEyebrow">${esc(rangeLabel)}</p>
            <h2 class="framePageTitle">${singleHero ? "Session frame" : "Session frames"}</h2>
            <p class="framePageMeta">${esc(masthead.student)}${masthead.date ? ` · ${esc(masthead.date)}` : ""} · ${esc(planTitle)}</p>
          </div>
          ${smallLogo}
        </header>
        <div class="frameRows">
          ${rows}
        </div>
      </section>`;
    })
    .join("\n");

  const expertPhotoBlock = trainerPhoto
    ? `<img class="expertPhotoImg" src="${trainerPhoto}" alt="${esc(createdBy)}" />`
    : `<div class="expertPhotoFallback" aria-hidden="true">${esc(frameInitials(createdBy))}</div>`;

  return `
<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <style>
      * { box-sizing: border-box; }
      @page { margin: 16px; }
      body {
        font-family: -apple-system, BlinkMacSystemFont, "Helvetica Neue", Arial, sans-serif;
        margin: 0;
        padding: 0;
        color: ${PDF.bodyText};
        background: ${PDF.pageBg};
        -webkit-font-smoothing: antialiased;
      }
      .cover {
        min-height: 94vh;
        padding: 28px 32px 22px;
        border: 4.5px solid ${PDF.brand};
        page-break-after: always;
        display: flex;
        flex-direction: column;
        align-items: stretch;
        text-align: left;
        position: relative;
        overflow: hidden;
      }
      .pageWatermark {
        position: absolute;
        left: 50%;
        top: 50%;
        width: min(52%, 320px);
        height: auto;
        max-height: 36%;
        object-fit: contain;
        opacity: 0.055;
        transform: translate(-50%, -50%);
        pointer-events: none;
        z-index: 0;
      }
      .pageWatermarkText {
        position: absolute;
        left: 50%;
        top: 50%;
        transform: translate(-50%, -50%);
        font-size: 64px;
        font-weight: 800;
        letter-spacing: 0.2em;
        color: ${PDF.brand};
        opacity: 0.045;
        pointer-events: none;
        z-index: 0;
      }
      .coverMain,
      .framePageHeader,
      .frameRows,
      .expertCard {
        position: relative;
        z-index: 1;
      }
      .coverMain {
        flex: 0 1 auto;
      }
      .coverLogoWrap {
        display: flex;
        justify-content: flex-start;
        margin: 0 0 18px;
      }
      .coverLogo {
        max-width: 220px;
        max-height: 72px;
        width: auto;
        height: auto;
        object-fit: contain;
      }
      .pageLogo {
        max-width: 128px;
        max-height: 44px;
        width: auto;
        height: auto;
        object-fit: contain;
        flex-shrink: 0;
      }
      .brandFallback {
        font-size: 20px;
        font-weight: 800;
        letter-spacing: 0.18em;
        color: ${PDF.brand};
        margin: 0;
      }
      .coverEyebrow {
        margin: 0 0 8px;
        font-size: 11px;
        font-weight: 800;
        letter-spacing: 0.18em;
        text-transform: uppercase;
        color: ${PDF.brand};
      }
      .masthead {
        display: grid;
        grid-template-columns: 1fr 1fr 1fr;
        gap: 14px;
        margin: 0 0 16px;
        padding-bottom: 12px;
        border-bottom: 2px solid ${PDF.brand};
      }
      .mastLabel {
        display: block;
        font-size: 8px;
        font-weight: 800;
        letter-spacing: 0.12em;
        text-transform: uppercase;
        color: ${PDF.subtleText};
        margin-bottom: 3px;
      }
      .mastValue {
        display: block;
        font-size: 14px;
        font-weight: 800;
        line-height: 1.25;
        color: ${PDF.headingText};
        word-break: break-word;
      }
      .coverTitle {
        margin: 0 0 10px;
        font-size: 26px;
        font-weight: 800;
        line-height: 1.2;
        letter-spacing: -0.02em;
        color: ${PDF.headingText};
        max-width: 560px;
      }
      .coverPurpose {
        margin: 0 0 18px;
        max-width: 560px;
        font-size: 14px;
        line-height: 1.5;
        color: ${PDF.mutedText};
        white-space: pre-wrap;
      }
      .metaRow {
        display: flex;
        gap: 14px;
        align-items: baseline;
      }
      .metaLabel {
        flex: 0 0 100px;
        font-size: 9px;
        font-weight: 700;
        color: ${PDF.subtleText};
        text-transform: uppercase;
        letter-spacing: 0.05em;
      }
      .metaValue {
        flex: 1;
        font-size: 11px;
        line-height: 1.35;
        font-weight: 600;
        color: ${PDF.bodyText};
        word-break: break-word;
      }
      .coverNotes {
        margin: 4px 0 0;
        padding-top: 10px;
        border-top: 1px solid ${PDF.rule};
        font-size: 12px;
        line-height: 1.5;
        color: ${PDF.mutedText};
        white-space: pre-wrap;
      }
      .coverNotes strong {
        color: ${PDF.bodyText};
        font-weight: 700;
      }
      .framesPage {
        page-break-before: always;
        min-height: 90vh;
        padding: 24px 24px 28px;
        border: 4.5px solid ${PDF.brand};
        display: flex;
        flex-direction: column;
        position: relative;
        overflow: hidden;
      }
      .framesPageFirst {
        page-break-before: auto;
      }
      .cover + .framesPageFirst {
        page-break-before: auto;
      }
      .framePageHeader {
        display: flex;
        justify-content: space-between;
        align-items: flex-start;
        gap: 16px;
        margin-bottom: 16px;
      }
      .framePageHeaderText {
        flex: 1;
        min-width: 0;
        padding-right: 8px;
      }
      .framePageEyebrow {
        margin: 0 0 6px;
        font-size: 10px;
        font-weight: 700;
        letter-spacing: 0.1em;
        text-transform: uppercase;
        color: ${PDF.subtleText};
      }
      .framePageTitle {
        margin: 0;
        font-size: 18px;
        font-weight: 800;
        line-height: 1.3;
        letter-spacing: -0.01em;
        color: ${PDF.headingText};
      }
      .framePageMeta {
        margin: 6px 0 0;
        font-size: 11px;
        font-weight: 600;
        color: ${PDF.mutedText};
      }
      .frameRows {
        flex: 1;
        display: flex;
        flex-direction: column;
        gap: 14px;
        justify-content: flex-start;
      }
      .frameRow {
        display: flex;
        flex-direction: row;
        align-items: stretch;
        gap: 10px;
        flex: 1;
        min-height: 0;
        padding: 8px;
        border: 1px solid ${PDF.rule};
        border-radius: 10px;
        background: transparent;
        page-break-inside: avoid;
      }
      .frameRow--hero {
        flex: 1 1 auto;
        min-height: 70vh;
      }
      .frameImgCol {
        flex: 0 0 86%;
        max-width: 86%;
        width: 86%;
        display: flex;
        align-items: center;
        justify-content: flex-start;
        background: #000;
        border-radius: 0;
        overflow: hidden;
        min-height: 240px;
      }
      .framesPage--hero .frameImgCol {
        min-height: 56vh;
      }
      .frameDualPair {
        display: flex;
        flex-direction: row;
        gap: 3px;
        width: 100%;
        align-items: stretch;
        background: #000;
      }
      .frameDualPane {
        flex: 1;
        overflow: hidden;
        aspect-ratio: 16 / 9;
        position: relative;
        background: #000;
        border: 1.5px solid #000;
        box-sizing: border-box;
      }
      .paneTag {
        position: absolute;
        top: 6px;
        left: 6px;
        z-index: 2;
        width: 16px;
        height: 16px;
        display: flex;
        align-items: center;
        justify-content: center;
        background: ${PDF.brand};
        color: #fff;
        font-size: 10px;
        font-weight: 800;
        line-height: 1;
      }
      .frameDualPane img {
        position: absolute;
        left: 0;
        width: 100%;
        height: 200%;
        object-fit: cover;
        object-position: center top;
      }
      .frameDualPane--bot img {
        top: -100%;
      }
      .frameSideImg {
        width: 100%;
        max-height: 62vh;
        object-fit: contain;
        background: #000;
        border: 1.5px solid #000;
        box-sizing: border-box;
      }
      .framesPage--hero .frameSideImg {
        max-height: 72vh;
      }
      .framePlaceholder {
        width: 100%;
        min-height: 180px;
        display: flex;
        align-items: center;
        justify-content: center;
        color: ${PDF.placeholderText};
        font-size: 12px;
        font-weight: 600;
        text-align: center;
        padding: 16px;
      }
      .frameTextCol {
        flex: 1;
        min-width: 0;
        display: flex;
        flex-direction: column;
        justify-content: flex-start;
        padding: 2px 2px 0;
        overflow: hidden;
      }
      .frameRowEyebrow {
        margin: 0 0 6px;
        font-size: 8px;
        font-weight: 700;
        letter-spacing: 0.1em;
        text-transform: uppercase;
        color: ${PDF.subtleText};
      }
      .figCaption {
        display: flex;
        align-items: center;
        gap: 8px;
        margin: 0 0 8px;
      }
      .figBadge {
        flex: 0 0 18px;
        width: 18px;
        height: 18px;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        background: ${PDF.brand};
        color: #fff;
        font-size: 11px;
        font-weight: 800;
        line-height: 1;
      }
      .figTitle {
        font-size: 12px;
        font-weight: 800;
        line-height: 1.3;
        color: ${PDF.headingText};
        word-break: break-word;
      }
      .frameRowTitle {
        margin: 0 0 8px;
        font-size: 12px;
        font-weight: 800;
        line-height: 1.3;
        letter-spacing: -0.01em;
        color: ${PDF.headingText};
        word-break: break-word;
      }
      .frameRowNotes {
        margin: 0;
        font-size: 10px;
        line-height: 1.45;
        color: ${PDF.bodyText};
        white-space: pre-wrap;
        overflow-wrap: anywhere;
        word-break: break-word;
        max-width: 100%;
      }
      .frameRowNotesMuted {
        margin: 0;
        font-size: 10px;
        line-height: 1.45;
        color: ${PDF.subtleText};
        font-style: italic;
      }
      .expertFooter {
        page-break-before: always;
        padding: 32px 28px;
        border: 4.5px solid ${PDF.brand};
        min-height: 70vh;
        display: flex;
        flex-direction: column;
        position: relative;
        overflow: hidden;
      }
      .expertCard {
        margin-top: 28px;
        display: grid;
        grid-template-columns: 1fr 1fr;
        gap: 20px;
        padding: 24px;
        border: 1px solid ${PDF.rule};
        border-radius: 14px;
        background: ${PDF.metaCardBg};
      }
      .expertCardHalf {
        display: flex;
        flex-direction: row;
        align-items: flex-start;
        gap: 18px;
        min-width: 0;
      }
      .expertCardHalf + .expertCardHalf {
        border-left: 1px solid ${PDF.rule};
        padding-left: 20px;
      }
      .expertSessionMeta {
        flex: 1;
        min-width: 0;
      }
      .expertSessionMeta .metaRow { margin-bottom: 10px; }
      .expertSessionMeta .metaRow:last-child { margin-bottom: 0; }
      .expertPhotoWrap {
        flex: 0 0 140px;
        width: 140px;
        height: 140px;
        border-radius: 70px;
        overflow: hidden;
        border: 3px solid ${PDF.brand};
        background: #ffffff;
        display: flex;
        align-items: center;
        justify-content: center;
      }
      .expertPhotoImg {
        width: 100%;
        height: 100%;
        object-fit: cover;
      }
      .expertPhotoFallback {
        width: 100%;
        height: 100%;
        display: flex;
        align-items: center;
        justify-content: center;
        font-size: 36px;
        font-weight: 800;
        color: ${PDF.brand};
        background: rgba(13, 59, 140, 0.08);
      }
      .expertInfo {
        flex: 1;
        min-width: 0;
        padding-top: 8px;
      }
      .expertEyebrow {
        margin: 0 0 8px;
        font-size: 11px;
        font-weight: 800;
        letter-spacing: 0.14em;
        text-transform: uppercase;
        color: ${PDF.brand};
      }
      .expertName {
        margin: 0 0 6px;
        font-size: 22px;
        font-weight: 800;
        letter-spacing: -0.02em;
        color: ${PDF.headingText};
      }
      .expertSpecialty {
        margin: 0 0 14px;
        font-size: 13px;
        font-weight: 600;
        color: ${PDF.mutedText};
      }
      .expertBio {
        margin: 0;
        font-size: 13px;
        line-height: 1.6;
        color: ${PDF.bodyText};
        white-space: pre-wrap;
        max-width: 420px;
      }
      .expertBioMuted {
        margin: 0;
        font-size: 13px;
        line-height: 1.6;
        color: ${PDF.subtleText};
        font-style: italic;
      }
      .emptyFrames {
        padding: 28px;
        font-size: 13px;
        color: ${PDF.subtleText};
      }
    </style>
  </head>
  <body>
    <section class="cover">
      ${pageWatermark}
      <div class="coverMain">
        <div class="coverLogoWrap">${coverLogo}</div>
        <header class="masthead">
          <div class="mastCell"><span class="mastLabel">Student</span><span class="mastValue">${esc(masthead.student)}</span></div>
          <div class="mastCell"><span class="mastLabel">Date</span><span class="mastValue">${esc(masthead.date || "—")}</span></div>
          <div class="mastCell"><span class="mastLabel">Topic</span><span class="mastValue">${esc(planTitle)}</span></div>
        </header>
        <p class="coverPurpose">${esc(purpose)}</p>
        ${coverNotesHtml}
      </div>
    </section>
    ${
      framePages ||
      `<p class="emptyFrames">No screenshots were attached to this plan.</p>`
    }
    ${
      createdBy || expertAbout || trainerPhoto || footerRows.length > 0
        ? `
    <footer class="expertFooter">
      ${pageWatermark}
      <header class="framePageHeader">
        <div class="framePageHeaderText">
          <p class="framePageEyebrow">Your Expert</p>
          <h2 class="framePageTitle">Expert &amp; session</h2>
        </div>
        ${smallLogo}
      </header>
      <div class="expertCard">
        <div class="expertCardHalf">
          <div class="expertPhotoWrap">${expertPhotoBlock}</div>
          <div class="expertInfo">
            <p class="expertEyebrow">NetQwix expert</p>
            <h3 class="expertName">${esc(createdBy)}</h3>
            ${
              expertSpecialty
                ? `<p class="expertSpecialty">${esc(expertSpecialty)}</p>`
                : ""
            }
            ${
              expertAbout
                ? `<p class="expertBio">${esc(expertAbout)}</p>`
                : `<p class="expertBioMuted">Expert profile details will appear here when available on the expert account.</p>`
            }
          </div>
        </div>
        <div class="expertCardHalf expertSessionMeta">
          <div>
            <p class="expertEyebrow">Session</p>
            ${footerMetaRows || `<p class="expertBioMuted">Session details unavailable.</p>`}
          </div>
        </div>
      </div>
    </footer>`
        : ""
    }
  </body>
</html>
`;
}
