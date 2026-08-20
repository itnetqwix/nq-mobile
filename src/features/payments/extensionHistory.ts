/** Role-aware session extension rows from session/transaction detail APIs. */

export type ExtensionBreakdownItem = {
  extension_index?: number;
  request_id?: string | null;
  minutes?: number;
  status?: string;
  requested_at?: string | Date | null;
  applied_at?: string | Date | null;
  charge_total_minor?: number;
  trainer_net_minor?: number;
  funding_source?: string | null;
  escrow_hold_id?: string | null;
  amount?: number;
};

export function formatExtensionBreakdownLine(
  item: ExtensionBreakdownItem,
  isTrainer: boolean
): string {
  const minor = isTrainer ? item.trainer_net_minor : item.charge_total_minor;
  const money =
    minor != null && Number.isFinite(Number(minor))
      ? `$${(Number(minor) / 100).toFixed(2)}`
      : item.amount != null && Number.isFinite(Number(item.amount))
        ? `$${Number(item.amount).toFixed(2)}`
        : "";
  const pay = money ? (isTrainer ? `earned ${money}` : `paid ${money}`) : "";
  const fund = item.funding_source ? ` · ${item.funding_source}` : "";
  const dateSrc = item.applied_at || item.requested_at;
  const when =
    dateSrc && !Number.isNaN(new Date(dateSrc).getTime())
      ? ` · ${new Date(dateSrc).toLocaleString(undefined, {
          dateStyle: "medium",
          timeStyle: "short",
        })}`
      : "";
  return `+${Number(item.minutes ?? 0)} min${pay ? ` · ${pay}` : ""}${fund} · ${item.status ?? "applied"}${when}`;
}

export function billExtensionsFromDetail(
  breakdown: ExtensionBreakdownItem[] | undefined,
  bookingExtensions:
    | Array<{ minutes?: number; amount?: number; status?: string }>
    | undefined,
  isTrainer: boolean
): Array<{ minutes: number; amount: number; status: string }> {
  if (breakdown && breakdown.length > 0) {
    return breakdown.map((row) => ({
      minutes: Number(row.minutes ?? 0),
      amount:
        (isTrainer
          ? Number(row.trainer_net_minor ?? 0)
          : Number(row.charge_total_minor ?? 0)) / 100,
      status: String(row.status ?? "applied"),
    }));
  }
  return (bookingExtensions ?? []).map((row) => ({
    minutes: Number(row.minutes ?? 0),
    amount: Number(row.amount ?? 0),
    status: String(row.status ?? "applied"),
  }));
}

/** Prefer aggregate trainee charge; never use primary escrow alone when extensions exist. */
export function sessionBillChargeTotal(args: {
  displayAmountTrainee?: number | null;
  primaryEscrowChargeDollars?: number | null;
  extensionCount: number;
}): number | null {
  if (
    args.displayAmountTrainee != null &&
    Number.isFinite(Number(args.displayAmountTrainee))
  ) {
    return Number(args.displayAmountTrainee);
  }
  if (args.extensionCount > 0) return null;
  return args.primaryEscrowChargeDollars ?? null;
}

export function holdLegsWithMinutes(
  holds: Array<Record<string, unknown>> | null | undefined,
  breakdown?: ExtensionBreakdownItem[] | null
) {
  if (!holds?.length) return null;
  return holds.map((hold) => {
    const holdId = String(hold.hold_id ?? hold._id ?? "");
    const row = (breakdown ?? []).find(
      (r) => r.escrow_hold_id && String(r.escrow_hold_id) === holdId
    );
    return {
      kind: hold.kind as string | undefined,
      chargeTotalMinor:
        Number(hold.chargeTotalMinor ?? hold.charge_total_minor ?? 0) || undefined,
      trainerNetMinor:
        Number(hold.trainerNetMinor ?? hold.trainer_net_minor ?? 0) || undefined,
      status: hold.status as string | undefined,
      funding_source: hold.funding_source as string | undefined,
      minutes: row?.minutes ?? (hold.minutes as number | undefined),
    };
  });
}
