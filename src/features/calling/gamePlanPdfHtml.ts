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
  rule: colorsLight.text,
  pageBg: "#ffffff",
} as const;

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
  traineeName?: string;
  logoDataUrl?: string | null;
  /** Optional purpose line (defaults from plan notes / session kind). */
  purpose?: string | null;
};

function logoBlock(meta?: GamePlanPdfMeta, cls = "pageLogo"): string {
  return meta?.logoDataUrl
    ? `<img class="${cls}" src="${meta.logoDataUrl}" alt="NetQwix" />`
    : `<p class="brandFallback">NETQWIX</p>`;
}

/**
 * GAME PLAN PDF skeleton (live + practice):
 * 1) Cover — full logo, title, why/when/who/trainee/frame count, notes
 * 2) One frame per page — logo top-right, title, image, description
 * Matches backend stitch intent in gamePlanPdfStitchService.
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
  const coverLogo = logoBlock(meta, "coverLogo");
  const smallLogo = logoBlock(meta, "pageLogo");

  const coverMetaRows = [
    `<div class="metaRow"><span class="metaLabel">Created by</span><span class="metaValue">${esc(createdBy)}</span></div>`,
    `<div class="metaRow"><span class="metaLabel">Created for</span><span class="metaValue">${esc(createdFor)}</span></div>`,
    `<div class="metaRow"><span class="metaLabel">Frames</span><span class="metaValue">${frameCount}</span></div>`,
    ...sessionHeaderLines.map(
      (line) =>
        `<div class="metaRow"><span class="metaLabel">Session</span><span class="metaValue">${esc(line)}</span></div>`
    ),
  ].join("\n");

  const framePages = imgDataUrls
    .map((src, i) => {
      const item = items[i];
      const frameTitle = item?.title?.trim() || `Frame ${i + 1}`;
      const frameDesc = item?.description?.trim() ?? "";
      const imageBlock = src
        ? `<img class="frameFullImg" src="${src}" alt="Frame ${i + 1}" />`
        : `<div class="framePlaceholder">Image unavailable</div>`;
      return `
      <section class="framePage">
        <header class="framePageHeader">
          <div>
            <p class="framePageEyebrow">Frame ${i + 1} of ${frameCount}</p>
            <h2 class="framePageTitle">${esc(frameTitle)}</h2>
          </div>
          ${smallLogo}
        </header>
        <div class="frameFullWrap">
          ${imageBlock}
        </div>
        ${
          frameDesc
            ? `<p class="framePageNotes">${esc(frameDesc)}</p>`
            : `<p class="framePageNotesMuted">No description for this frame.</p>`
        }
      </section>`;
    })
    .join("\n");

  return `
<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <style>
      * { box-sizing: border-box; }
      @page { margin: 18px; }
      body {
        font-family: -apple-system, BlinkMacSystemFont, "Helvetica Neue", Arial, sans-serif;
        margin: 0;
        padding: 0;
        color: ${PDF.bodyText};
        background: ${PDF.pageBg};
      }
      .cover {
        min-height: 92vh;
        padding: 28px 24px 32px;
        border: 6px solid ${PDF.brand};
        page-break-after: always;
        display: flex;
        flex-direction: column;
      }
      .coverLogoWrap {
        display: flex;
        justify-content: center;
        margin: 12px 0 28px;
      }
      .coverLogo {
        max-width: 260px;
        max-height: 88px;
        object-fit: contain;
      }
      .brandFallback {
        font-size: 18px;
        font-weight: 800;
        letter-spacing: 0.16em;
        color: ${PDF.brand};
        margin: 0;
      }
      .coverEyebrow {
        margin: 0 0 8px;
        font-size: 11px;
        font-weight: 800;
        letter-spacing: 0.16em;
        text-transform: uppercase;
        color: ${PDF.brand};
        text-align: center;
      }
      .coverTitle {
        margin: 0 0 16px;
        font-size: 26px;
        font-weight: 800;
        line-height: 1.25;
        text-align: center;
        color: ${PDF.headingText};
      }
      .coverPurpose {
        margin: 0 auto 24px;
        max-width: 520px;
        font-size: 13px;
        line-height: 1.5;
        text-align: center;
        color: ${PDF.mutedText};
        white-space: pre-wrap;
      }
      .metaCard {
        margin-top: auto;
        border-top: 2px solid ${PDF.rule};
        padding-top: 16px;
        display: flex;
        flex-direction: column;
        gap: 8px;
      }
      .metaRow {
        display: flex;
        gap: 12px;
        align-items: flex-start;
      }
      .metaLabel {
        flex: 0 0 96px;
        font-size: 11px;
        font-weight: 700;
        color: ${PDF.subtleText};
        text-transform: uppercase;
        letter-spacing: 0.04em;
      }
      .metaValue {
        flex: 1;
        font-size: 12px;
        line-height: 1.4;
        color: ${PDF.bodyText};
      }
      .coverNotes {
        margin-top: 12px;
        font-size: 12px;
        line-height: 1.45;
        color: ${PDF.mutedText};
        white-space: pre-wrap;
      }
      .framePage {
        page-break-before: always;
        min-height: 88vh;
        padding: 18px 16px 24px;
        border: 5px solid ${PDF.brand};
      }
      /* Cover already breaks — avoid an empty sheet before the first frame. */
      .cover + .framePage {
        page-break-before: auto;
      }
      .framePageHeader {
        display: flex;
        justify-content: space-between;
        align-items: flex-start;
        gap: 12px;
        margin-bottom: 14px;
      }
      .framePageEyebrow {
        margin: 0 0 4px;
        font-size: 10px;
        font-weight: 700;
        letter-spacing: 0.08em;
        text-transform: uppercase;
        color: ${PDF.subtleText};
      }
      .framePageTitle {
        margin: 0;
        font-size: 16px;
        font-weight: 800;
        line-height: 1.3;
        color: ${PDF.headingText};
      }
      .pageLogo {
        max-width: 120px;
        max-height: 40px;
        object-fit: contain;
        flex-shrink: 0;
      }
      .frameFullWrap {
        width: 100%;
        min-height: 420px;
        display: flex;
        align-items: center;
        justify-content: center;
        background: ${PDF.placeholderBg};
        border-radius: 6px;
        overflow: hidden;
      }
      .frameFullImg {
        width: 100%;
        max-height: 560px;
        object-fit: contain;
        background: #ffffff;
      }
      .framePlaceholder {
        width: 100%;
        min-height: 360px;
        display: flex;
        align-items: center;
        justify-content: center;
        color: ${PDF.placeholderText};
        font-size: 13px;
        font-weight: 600;
      }
      .framePageNotes {
        margin: 14px 0 0;
        font-size: 12px;
        line-height: 1.5;
        color: ${PDF.bodyText};
        white-space: pre-wrap;
      }
      .framePageNotesMuted {
        margin: 14px 0 0;
        font-size: 12px;
        line-height: 1.5;
        color: ${PDF.subtleText};
        font-style: italic;
      }
      .expertFooter {
        page-break-before: always;
        padding: 24px;
        border: 5px solid ${PDF.brand};
      }
      .expertFooter h2 {
        margin: 0 0 8px;
        font-size: 14px;
        font-weight: 800;
        color: ${PDF.headingText};
      }
      .expertBio p {
        margin: 0 0 10px;
        font-size: 12px;
        line-height: 1.45;
        color: ${PDF.bodyText};
        white-space: pre-wrap;
      }
      .expertName {
        margin: 0;
        font-size: 14px;
        font-weight: 800;
        color: ${PDF.headingText};
      }
      .emptyFrames {
        padding: 24px;
        font-size: 13px;
        color: ${PDF.subtleText};
      }
    </style>
  </head>
  <body>
    <section class="cover">
      <div class="coverLogoWrap">${coverLogo}</div>
      <p class="coverEyebrow">NetQwix Game Plan</p>
      <h1 class="coverTitle">${esc(planTitle)}</h1>
      <p class="coverPurpose">${esc(purpose)}</p>
      <div class="metaCard">
        ${coverMetaRows}
        ${
          sessionNotes && sessionNotes !== purpose
            ? `<p class="coverNotes"><strong>Plan notes:</strong> ${esc(sessionNotes)}</p>`
            : ""
        }
      </div>
    </section>
    ${
      framePages ||
      `<p class="emptyFrames">No screenshots were attached to this plan.</p>`
    }
    ${
      createdBy || expertAbout
        ? `
    <footer class="expertFooter">
      <header class="framePageHeader">
        <h2>Expert</h2>
        ${smallLogo}
      </header>
      ${expertAbout ? `<div class="expertBio"><p>${esc(expertAbout)}</p></div>` : ""}
      ${createdBy ? `<p class="expertName">${esc(createdBy)}</p>` : ""}
    </footer>`
        : ""
    }
  </body>
</html>
`;
}
