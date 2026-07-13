import type { ReportScreenshotItem } from "./reportDataUtils";
import {
  formatGamePlanSessionHeaderLines,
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

function chunkFrames<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    out.push(items.slice(i, i + size));
  }
  return out;
}

function frameInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "NQ";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ""}${parts[1][0] ?? ""}`.toUpperCase();
}

/**
 * GAME PLAN PDF skeleton (live + practice):
 * 1) Cover — centered logo, title, purpose, meta card
 * 2) Two frames per page — image left, title + description right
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
  const sessionHeaderLines = formatGamePlanSessionHeaderLines(meta ?? {});
  const sessionNotes = planNotes.trim();
  const purpose =
    meta?.purpose?.trim() ||
    sessionNotes ||
    (meta?.sessionKindLabel?.trim()
      ? `Created for ${meta.sessionKindLabel.trim().toLowerCase()}.`
      : "Session game plan with annotated frames.");
  const frameCount = Math.max(imgDataUrls.length, items.length);
  const createdBy = meta?.trainerName?.trim() || "Coach";
  const createdFor = meta?.traineeName?.trim() || "Trainee";
  const expertAbout = meta?.trainerAbout?.trim() ?? "";
  const expertSpecialty = meta?.trainerSpecialty?.trim() ?? "";
  const trainerPhoto = meta?.trainerImageDataUrl?.trim() || "";
  const coverLogo = logoImg(meta, "coverLogo");
  const smallLogo = logoImg(meta, "pageLogo");

  const coverMetaRows = [
    `<div class="metaRow"><span class="metaLabel">Created by</span><span class="metaValue">${esc(createdBy)}</span></div>`,
    `<div class="metaRow"><span class="metaLabel">Created for</span><span class="metaValue">${esc(createdFor)}</span></div>`,
    `<div class="metaRow"><span class="metaLabel">Frames</span><span class="metaValue">${frameCount}</span></div>`,
    ...sessionHeaderLines.map(
      (line) =>
        `<div class="metaRow"><span class="metaLabel">Session</span><span class="metaValue">${esc(line)}</span></div>`
    ),
  ].join("\n");

  const frameEntries = Array.from({ length: frameCount }, (_, i) => ({
    index: i,
    src: imgDataUrls[i] ?? null,
    item: items[i],
  }));

  const framePages = chunkFrames(frameEntries, FRAMES_PER_PAGE)
    .map((pair, pageIndex) => {
      const first = pair[0]?.index ?? 0;
      const last = pair[pair.length - 1]?.index ?? first;
      const rangeLabel =
        first === last
          ? `Frame ${first + 1} of ${frameCount}`
          : `Frames ${first + 1}–${last + 1} of ${frameCount}`;

      const rows = pair
        .map(({ index, src, item }) => {
          const frameTitle = item?.title?.trim() || `Frame ${index + 1}`;
          const frameDesc = item?.description?.trim() ?? "";
          const imageBlock = src
            ? `<img class="frameSideImg" src="${src}" alt="Frame ${index + 1}" />`
            : `<div class="framePlaceholder">Image unavailable</div>`;
          return `
        <article class="frameRow">
          <div class="frameImgCol">${imageBlock}</div>
          <div class="frameTextCol">
            <p class="frameRowEyebrow">Frame ${index + 1} of ${frameCount}</p>
            <h2 class="frameRowTitle">${esc(frameTitle)}</h2>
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
      <section class="framesPage${pageIndex === 0 ? " framesPageFirst" : ""}">
        <header class="framePageHeader">
          <div class="framePageHeaderText">
            <p class="framePageEyebrow">${esc(rangeLabel)}</p>
            <h2 class="framePageTitle">Session frames</h2>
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
        padding: 36px 40px 40px;
        border: 5px solid ${PDF.brand};
        page-break-after: always;
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        text-align: center;
      }
      .coverLogoWrap {
        display: flex;
        justify-content: center;
        margin: 0 0 28px;
      }
      .coverLogo {
        max-width: 280px;
        max-height: 96px;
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
        margin: 0 0 12px;
        font-size: 11px;
        font-weight: 800;
        letter-spacing: 0.18em;
        text-transform: uppercase;
        color: ${PDF.brand};
      }
      .coverTitle {
        margin: 0 0 14px;
        font-size: 28px;
        font-weight: 800;
        line-height: 1.22;
        letter-spacing: -0.02em;
        color: ${PDF.headingText};
        max-width: 540px;
      }
      .coverPurpose {
        margin: 0 auto 28px;
        max-width: 480px;
        font-size: 14px;
        line-height: 1.55;
        color: ${PDF.mutedText};
        white-space: pre-wrap;
      }
      .metaCard {
        width: 100%;
        max-width: 460px;
        margin: 0 auto;
        padding: 22px 26px;
        border: 1px solid ${PDF.rule};
        border-radius: 12px;
        background: ${PDF.metaCardBg};
        text-align: left;
        display: flex;
        flex-direction: column;
        gap: 12px;
      }
      .metaRow {
        display: flex;
        gap: 16px;
        align-items: baseline;
      }
      .metaLabel {
        flex: 0 0 104px;
        font-size: 11px;
        font-weight: 700;
        color: ${PDF.subtleText};
        text-transform: uppercase;
        letter-spacing: 0.05em;
      }
      .metaValue {
        flex: 1;
        font-size: 13px;
        line-height: 1.45;
        font-weight: 600;
        color: ${PDF.bodyText};
      }
      .coverNotes {
        margin: 4px 0 0;
        padding-top: 12px;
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
        border: 5px solid ${PDF.brand};
        display: flex;
        flex-direction: column;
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
      .frameRows {
        flex: 1;
        display: flex;
        flex-direction: column;
        gap: 18px;
        justify-content: flex-start;
      }
      .frameRow {
        display: flex;
        flex-direction: row;
        align-items: stretch;
        gap: 16px;
        flex: 1;
        min-height: 280px;
        padding: 12px;
        border: 1px solid ${PDF.rule};
        border-radius: 12px;
        background: ${PDF.metaCardBg};
        page-break-inside: avoid;
      }
      .frameImgCol {
        flex: 0 0 48%;
        max-width: 48%;
        display: flex;
        align-items: center;
        justify-content: center;
        background: #ffffff;
        border-radius: 8px;
        overflow: hidden;
        min-height: 240px;
      }
      .frameSideImg {
        width: 100%;
        max-height: 320px;
        object-fit: contain;
        background: #ffffff;
      }
      .framePlaceholder {
        width: 100%;
        min-height: 220px;
        display: flex;
        align-items: center;
        justify-content: center;
        color: ${PDF.placeholderText};
        font-size: 13px;
        font-weight: 600;
        text-align: center;
        padding: 16px;
      }
      .frameTextCol {
        flex: 1;
        min-width: 0;
        display: flex;
        flex-direction: column;
        justify-content: center;
        padding: 4px 4px 4px 0;
      }
      .frameRowEyebrow {
        margin: 0 0 8px;
        font-size: 10px;
        font-weight: 700;
        letter-spacing: 0.1em;
        text-transform: uppercase;
        color: ${PDF.subtleText};
      }
      .frameRowTitle {
        margin: 0 0 10px;
        font-size: 17px;
        font-weight: 800;
        line-height: 1.3;
        letter-spacing: -0.01em;
        color: ${PDF.headingText};
      }
      .frameRowNotes {
        margin: 0;
        font-size: 13px;
        line-height: 1.55;
        color: ${PDF.bodyText};
        white-space: pre-wrap;
      }
      .frameRowNotesMuted {
        margin: 0;
        font-size: 13px;
        line-height: 1.55;
        color: ${PDF.subtleText};
        font-style: italic;
      }
      .expertFooter {
        page-break-before: always;
        padding: 32px 28px;
        border: 5px solid ${PDF.brand};
        min-height: 70vh;
        display: flex;
        flex-direction: column;
      }
      .expertCard {
        margin-top: 28px;
        display: flex;
        flex-direction: row;
        align-items: flex-start;
        gap: 24px;
        padding: 24px;
        border: 1px solid ${PDF.rule};
        border-radius: 14px;
        background: ${PDF.metaCardBg};
      }
      .expertPhotoWrap {
        flex: 0 0 148px;
        width: 148px;
        height: 148px;
        border-radius: 74px;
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
      <div class="coverInner">
        <div class="coverLogoWrap">${coverLogo}</div>
        <p class="coverEyebrow">NetQwix Game Plan</p>
        <h1 class="coverTitle">${esc(planTitle)}</h1>
        <p class="coverPurpose">${esc(purpose)}</p>
        <div class="metaCard">
          ${coverMetaRows}
          ${
            sessionNotes && sessionNotes !== purpose
              ? `<p class="coverNotes"><strong>Plan notes</strong><br/>${esc(sessionNotes)}</p>`
              : ""
          }
        </div>
      </div>
    </section>
    ${
      framePages ||
      `<p class="emptyFrames">No screenshots were attached to this plan.</p>`
    }
    ${
      createdBy || expertAbout || trainerPhoto
        ? `
    <footer class="expertFooter">
      <header class="framePageHeader">
        <div class="framePageHeaderText">
          <p class="framePageEyebrow">Your coach</p>
          <h2 class="framePageTitle">Expert</h2>
        </div>
        ${smallLogo}
      </header>
      <div class="expertCard">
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
              : `<p class="expertBioMuted">Coach profile details will appear here when available on the trainer account.</p>`
          }
        </div>
      </div>
    </footer>`
        : ""
    }
  </body>
</html>
`;
}
