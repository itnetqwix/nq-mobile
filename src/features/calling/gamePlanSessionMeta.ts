/**
 * Session metadata for game plan PDF — people on the cover; date / duration /
 * session ID / time zones in the footer.
 */

export type GamePlanSessionMetaInput = {
  sessionId?: string;
  startTime?: Date | string | null;
  endTime?: Date | string | null;
  durationMinutes?: number | null;
  totalExtendedMinutes?: number;
  isInstant?: boolean;
  /** Overrides Instant/Scheduled label (e.g. practice PDF). */
  sessionKindLabel?: string | null;
  /** Booking timezone (often the Enthusiast's booking TZ). */
  timeZone?: string | null;
  trainerTimeZone?: string | null;
  traineeTimeZone?: string | null;
  clipsReviewedCount?: number;
  trainerName?: string;
  traineeName?: string;
  firstPublishedAt?: Date | string | null;
  publishedAt?: Date | string | null;
  publishStatus?: "draft" | "published" | null;
  updatedAt?: Date | string | null;
  frameCount?: number;
  /** Instant the PDF was generated — footer "Created" stamp. */
  generatedAt?: Date | string | null;
  /** IANA zone used for the Created stamp. Falls back to trainer/session/local. */
  generatedTimeZone?: string | null;
};

export type GamePlanMetaRow = { label: string; value: string };

function toDate(value: Date | string | null | undefined): Date | null {
  if (!value) return null;
  const d = value instanceof Date ? value : new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

function detectLocalTimeZone(): string | null {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || null;
  } catch {
    return null;
  }
}

function ordinalDay(n: number): string {
  const v = n % 100;
  if (v >= 11 && v <= 13) return `${n}th`;
  switch (n % 10) {
    case 1:
      return `${n}st`;
    case 2:
      return `${n}nd`;
    case 3:
      return `${n}rd`;
    default:
      return `${n}th`;
  }
}

function dateParts(d: Date, timeZone?: string | null): Intl.DateTimeFormatPart[] {
  const opts: Intl.DateTimeFormatOptions = {
    year: "numeric",
    month: "long",
    day: "numeric",
    timeZone: timeZone || undefined,
  };
  try {
    return new Intl.DateTimeFormat("en-US", opts).formatToParts(d);
  } catch {
    return new Intl.DateTimeFormat("en-US", {
      year: "numeric",
      month: "long",
      day: "numeric",
    }).formatToParts(d);
  }
}

/** Same print date as the PDF filename: "August 14th, 2026". */
export function formatGamePlanOrdinalDate(
  d: Date,
  timeZone?: string | null
): string {
  const parts = dateParts(d, timeZone);
  const month = parts.find((p) => p.type === "month")?.value ?? "January";
  const day = Number(parts.find((p) => p.type === "day")?.value ?? "1");
  const year = parts.find((p) => p.type === "year")?.value ?? "";
  return `${month} ${ordinalDay(day)}, ${year}`;
}

function formatClock(d: Date, timeZone?: string | null): string {
  try {
    return d.toLocaleTimeString("en-US", {
      hour: "numeric",
      minute: "2-digit",
      timeZone: timeZone || undefined,
    });
  } catch {
    return d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  }
}

function formatDate(d: Date, timeZone?: string | null): string {
  return formatGamePlanOrdinalDate(d, timeZone);
}

function formatStamp(d: Date, timeZone?: string | null): string {
  return `${formatGamePlanOrdinalDate(d, timeZone)}, ${formatClock(d, timeZone)}`;
}

/** Short TZ label, e.g. "America/New_York (EDT)". */
export function formatTimeZoneLabel(
  timeZone: string | null | undefined,
  at: Date
): string | null {
  const tz = timeZone?.trim();
  if (!tz) return null;
  try {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone: tz,
      timeZoneName: "short",
    }).formatToParts(at);
    const abbr = parts.find((p) => p.type === "timeZoneName")?.value;
    return abbr ? `${tz} (${abbr})` : tz;
  } catch {
    return tz;
  }
}

function rangeInZone(
  start: Date,
  end: Date | null,
  timeZone: string | null
): string {
  if (end && end.getTime() > start.getTime()) {
    return `${formatClock(start, timeZone)}–${formatClock(end, timeZone)}`;
  }
  return formatClock(start, timeZone);
}

function resolveZones(meta: GamePlanSessionMetaInput): {
  expertTz: string | null;
  enthusiastTz: string | null;
} {
  const bookingTz = meta.timeZone?.trim() || null;
  return {
    expertTz: meta.trainerTimeZone?.trim() || bookingTz,
    enthusiastTz: meta.traineeTimeZone?.trim() || bookingTz,
  };
}

function resolveCreatedZone(meta: GamePlanSessionMetaInput): string | null {
  return (
    meta.generatedTimeZone?.trim() ||
    meta.trainerTimeZone?.trim() ||
    meta.timeZone?.trim() ||
    detectLocalTimeZone()
  );
}

export type GamePlanMasthead = {
  student: string;
  date: string;
};

/** Top-of-page identity: student, date. Topic is the plan title at the call site. */
export function formatGamePlanMasthead(
  meta: GamePlanSessionMetaInput
): GamePlanMasthead {
  const student = meta.traineeName?.trim() || "Enthusiast";
  const start = toDate(meta.startTime);
  const { expertTz, enthusiastTz } = resolveZones(meta);
  const date = start
    ? formatDate(start, enthusiastTz || expertTz)
    : "";
  return { student, date };
}

/** Cover: who / what — keep this short so the first page is not empty chrome. */
export function formatGamePlanCoverRows(
  meta: GamePlanSessionMetaInput
): GamePlanMetaRow[] {
  const rows: GamePlanMetaRow[] = [];
  const expert = meta.trainerName?.trim();
  const enthusiast = meta.traineeName?.trim();
  if (expert) rows.push({ label: "Expert", value: expert });
  if (enthusiast) rows.push({ label: "Enthusiast", value: enthusiast });

  const lessonType =
    meta.sessionKindLabel?.trim() ||
    (meta.isInstant ? "Instant lesson" : "Scheduled lesson");
  rows.push({ label: "Lesson", value: lessonType });

  const frames = Number(meta.frameCount ?? 0);
  if (frames > 0) rows.push({ label: "Frames", value: String(frames) });

  const clips = Number(meta.clipsReviewedCount ?? 0);
  if (clips > 0) rows.push({ label: "Clips reviewed", value: String(clips) });

  return rows;
}

/** Footer: when / how long / which session — with both parties' time zones. */
export function formatGamePlanFooterRows(
  meta: GamePlanSessionMetaInput
): GamePlanMetaRow[] {
  const rows: GamePlanMetaRow[] = [];
  const start = toDate(meta.startTime);
  const end = toDate(meta.endTime);
  const { expertTz, enthusiastTz } = resolveZones(meta);
  const primaryTz = enthusiastTz || expertTz || null;
  const createdAt = toDate(meta.generatedAt) ?? new Date();
  const createdTz = resolveCreatedZone(meta);
  const createdTzLabel = formatTimeZoneLabel(createdTz, createdAt);
  rows.push({
    label: "Created",
    value: createdTzLabel
      ? `${formatStamp(createdAt, createdTz)} · ${createdTzLabel}`
      : formatStamp(createdAt, createdTz),
  });

  const sid = meta.sessionId ? String(meta.sessionId).trim() : "";
  if (sid) {
    rows.push({
      label: "Session ID",
      value: sid.length >= 8 ? `…${sid.slice(-8)}` : sid,
    });
  }

  const firstPub =
    toDate(meta.firstPublishedAt) ?? toDate(meta.publishedAt);
  const updated = toDate(meta.updatedAt);
  if (firstPub && updated && updated.getTime() - firstPub.getTime() > 60_000) {
    rows.push({ label: "Updated", value: formatStamp(updated, primaryTz) });
  } else if (firstPub) {
    rows.push({ label: "Published", value: formatStamp(firstPub, primaryTz) });
  } else if (meta.publishStatus === "published" && updated) {
    rows.push({ label: "Published", value: formatStamp(updated, primaryTz) });
  } else if (meta.publishStatus === "draft") {
    rows.push({ label: "Status", value: "Draft" });
  }

  if (start) {
    rows.push({ label: "Date", value: formatDate(start, primaryTz) });

    if (enthusiastTz && expertTz && expertTz !== enthusiastTz) {
      rows.push({
        label: "Enthusiast time",
        value: `${rangeInZone(start, end, enthusiastTz)} · ${
          formatTimeZoneLabel(enthusiastTz, start) ?? enthusiastTz
        }`,
      });
      rows.push({
        label: "Expert time",
        value: `${rangeInZone(start, end, expertTz)} · ${
          formatTimeZoneLabel(expertTz, start) ?? expertTz
        }`,
      });
    } else {
      const tz = enthusiastTz || expertTz;
      rows.push({
        label: "Time",
        value: tz
          ? `${rangeInZone(start, end, tz)} · ${formatTimeZoneLabel(tz, start) ?? tz}`
          : rangeInZone(start, end, null),
      });
    }
  }

  const baseMin = meta.durationMinutes ?? null;
  const extMin = Number(meta.totalExtendedMinutes ?? 0);
  if (baseMin != null && baseMin > 0) {
    let duration = `${baseMin} min`;
    if (extMin > 0) duration += ` (+${extMin} extended)`;
    rows.push({ label: "Duration", value: duration });
  } else if (extMin > 0) {
    rows.push({ label: "Duration", value: `+${extMin} min extended` });
  }

  return rows;
}

/**
 * @deprecated Prefer formatGamePlanCoverRows + formatGamePlanFooterRows.
 * Kept for callers that still expect a flat string list.
 */
export function formatGamePlanSessionHeaderLines(
  meta: GamePlanSessionMetaInput
): string[] {
  return [
    ...formatGamePlanCoverRows(meta).map((r) => `${r.label}: ${r.value}`),
    ...formatGamePlanFooterRows(meta).map((r) => `${r.label}: ${r.value}`),
  ];
}
