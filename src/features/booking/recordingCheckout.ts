/** Ledger titles for locker / recording plan purchases. */

export function lockerLedgerTitle(meta?: {
  plan_label?: unknown;
  plan_id?: unknown;
  interval?: unknown;
} | null): string {
  const label = String(meta?.plan_label ?? "").trim();
  const rawId = String(meta?.plan_id ?? "").trim();
  const pretty =
    label ||
    (rawId === "plus_5gb"
      ? "Plus"
      : rawId === "pro_10gb"
        ? "Pro"
        : rawId === "max_25gb"
          ? "Max"
          : rawId.replace(/_/g, " ") || "plan");
  const interval = String(meta?.interval ?? "").trim();
  const iv =
    interval === "yearly"
      ? "yearly"
      : interval === "monthly"
        ? "monthly"
        : interval || null;
  return iv
    ? `Locker & recording · ${pretty} (${iv})`
    : `Locker & recording · ${pretty}`;
}
