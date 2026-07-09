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
};

/** Single-flow GAME PLAN layout — matches server stitch + web `#report-pdf`. */
export function buildGamePlanPdfHtml(
  imgDataUrls: Array<string | null>,
  planTitle: string,
  planNotes: string,
  items: ReportScreenshotItem[],
  meta?: GamePlanPdfMeta
): string {
  const sessionHeaderLines = formatGamePlanSessionHeaderLines(meta ?? {});
  const headerHtml = sessionHeaderLines
    .map((line) => `<p>${esc(line)}</p>`)
    .join("\n");

  const logoBlock = meta?.logoDataUrl
    ? `<img class="headerLogo" src="${meta.logoDataUrl}" alt="NetQwix" />`
    : `<p class="brandFallback">NETQWIX</p>`;

  const frameBlocks = imgDataUrls
    .map((src, i) => {
      const item = items[i];
      const frameTitle = item?.title?.trim() ?? "";
      const frameDesc = item?.description?.trim() ?? "";
      const captionBlock =
        frameTitle || frameDesc
          ? `<div class="frameCaption">
              ${frameTitle ? `<p class="frameTitle">${esc(frameTitle)}</p>` : ""}
              ${frameDesc ? `<p class="frameNotes">${esc(frameDesc)}</p>` : ""}
            </div>`
          : "";
      const imageBlock = src
        ? `<img src="${src}" alt="Frame ${i + 1}" />`
        : `<div class="framePlaceholder">Image unavailable</div>`;
      return `
        <section class="frame">
          <div class="frameRow">
            <div class="frameImg">
              ${imageBlock}
            </div>
            ${captionBlock}
          </div>
          <hr class="rule" />
        </section>
      `;
    })
    .join("\n");

  const sessionNotes = planNotes.trim();
  const expertAbout = meta?.trainerAbout?.trim() ?? "";
  const expertName = meta?.trainerName?.trim() ?? "";

  return `
<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <style>
      * { box-sizing: border-box; }
      @page { margin: 12px; }
      body {
        font-family: -apple-system, BlinkMacSystemFont, "Helvetica Neue", Arial, sans-serif;
        margin: 0;
        padding: 10px;
        color: ${PDF.bodyText};
        border: 6px solid ${PDF.brand};
      }
      .header {
        display: flex;
        justify-content: space-between;
        align-items: flex-start;
        gap: 10px;
        margin-bottom: 8px;
      }
      .headerMain { flex: 1; min-width: 0; }
      .brandLabel {
        margin: 0 0 2px;
        font-size: 10px;
        font-weight: 800;
        letter-spacing: 0.14em;
        text-transform: uppercase;
        color: ${PDF.brand};
      }
      h1.planTitle {
        margin: 0;
        font-size: 18px;
        font-weight: 800;
        line-height: 1.25;
        color: ${PDF.headingText};
      }
      .headerLogo {
        max-width: 168px;
        max-height: 52px;
        object-fit: contain;
        flex-shrink: 0;
      }
      .brandFallback {
        font-size: 12px;
        font-weight: 700;
        letter-spacing: 0.12em;
        color: ${PDF.brand};
        margin: 0;
      }
      .meta p {
        margin: 2px 0;
        font-size: 11px;
        line-height: 1.4;
      }
      .sessionNotes {
        margin: 6px 0 0;
        font-size: 10px;
        line-height: 1.45;
        white-space: pre-wrap;
        color: ${PDF.mutedText};
      }
      hr.rule {
        border: none;
        border-top: 2px solid ${PDF.rule};
        margin: 10px 0;
      }
      .frame {
        page-break-inside: avoid;
        margin: 0 0 2px;
      }
      .frameRow {
        display: flex;
        align-items: flex-start;
        gap: 10px;
      }
      .frameImg {
        flex: 0 0 48%;
        max-width: 48%;
      }
      .frameImg img {
        width: 100%;
        max-height: 420px;
        object-fit: contain;
        border-radius: 4px;
      }
      .framePlaceholder {
        width: 100%;
        min-height: 180px;
        max-height: 420px;
        display: flex;
        align-items: center;
        justify-content: center;
        background: ${PDF.placeholderBg};
        border-radius: 4px;
        color: ${PDF.placeholderText};
        font-size: 12px;
        font-weight: 600;
      }
      .frameCaption {
        flex: 1;
        min-width: 0;
        padding-top: 2px;
      }
      .frameTitle {
        font-size: 11px;
        font-weight: 700;
        line-height: 1.35;
        color: ${PDF.headingText};
        margin: 0 0 4px;
      }
      .frameNotes {
        font-size: 10px;
        line-height: 1.45;
        color: ${PDF.bodyText};
        margin: 0;
        white-space: pre-wrap;
      }
      .expertFooter {
        display: flex;
        justify-content: space-between;
        align-items: flex-start;
        gap: 16px;
        margin-top: 8px;
        page-break-inside: avoid;
      }
      .expertFooter h2 {
        margin: 0 0 6px;
        font-size: 14px;
        font-weight: 700;
        color: ${PDF.headingText};
      }
      .expertBio {
        flex: 1;
        max-width: 62%;
      }
      .expertBio p {
        margin: 0;
        font-size: 10px;
        line-height: 1.4;
        color: ${PDF.bodyText};
        white-space: pre-wrap;
      }
      .expertName {
        font-size: 14px;
        font-weight: 700;
        color: ${PDF.headingText};
        white-space: nowrap;
        margin: 0;
      }
      .emptyFrames {
        font-size: 12px;
        color: ${PDF.subtleText};
      }
    </style>
  </head>
  <body>
    <header class="header">
      <div class="headerMain">
        <p class="brandLabel">Game Plan</p>
        <h1 class="planTitle">${esc(planTitle)}</h1>
      </div>
      ${logoBlock}
    </header>
    <div class="meta">
      ${headerHtml}
      ${sessionNotes ? `<p class="sessionNotes"><strong>Notes:</strong> ${esc(sessionNotes)}</p>` : ""}
    </div>
    <hr class="rule" />
    <div class="frames">
      ${
        frameBlocks ||
        `<p class="emptyFrames">No screenshots were attached to this plan.</p>`
      }
    </div>
    ${
      expertName || expertAbout
        ? `
    <hr class="rule" />
    <footer class="expertFooter">
      <div class="expertBio">
        <h2>Expert</h2>
        ${expertAbout ? `<p>${esc(expertAbout)}</p>` : ""}
      </div>
      ${expertName ? `<p class="expertName">${esc(expertName)}</p>` : ""}
    </footer>
    `
        : ""
    }
  </body>
</html>
`;

}
