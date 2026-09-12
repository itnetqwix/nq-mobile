export type RefundTransferLeg = {
  destination?: "wallet" | "card" | "bank";
  status?: "pending" | "processing" | "completed" | "failed";
  amount_minor?: number;
  expected_by?: string;
  completed_at?: string | null;
  failure_reason?: string | null;
};

export type RefundTransfer = Omit<RefundTransferLeg, "destination"> & {
  destination?: "wallet" | "card" | "bank" | "mixed";
  legs?: RefundTransferLeg[];
};

function formatLeg(leg: RefundTransferLeg): string {
  const dest = leg.destination;
  const amount =
    leg.amount_minor != null && Number.isFinite(Number(leg.amount_minor))
      ? `$${(Number(leg.amount_minor) / 100).toFixed(2)}`
      : "";
  if (leg.status === "failed") {
    return leg.failure_reason || `${dest === "card" ? "Card" : dest === "bank" ? "Bank" : "Wallet"} refund failed`;
  }
  if (dest === "wallet" && leg.status === "completed") {
    return amount ? `Refunded ${amount} to your NetQwix wallet` : "Refunded to your NetQwix wallet";
  }
  if (dest === "card") {
    const base =
      leg.status === "completed"
        ? "Refund sent to your card (5–10 business days)"
        : "Refund to card processing…";
    return amount ? `${base} · ${amount}` : base;
  }
  if (dest === "bank") {
    if (leg.status === "completed") {
      return amount ? `Transfer to your bank completed · ${amount}` : "Transfer to your bank completed";
    }
    return amount ? `Bank transfer processing · ${amount}` : "Bank transfer processing (within 24 hours)";
  }
  return amount || "";
}

export function formatRefundTransferLabel(transfer: RefundTransfer | null | undefined): string | null {
  if (!transfer?.destination) return null;

  const legs = Array.isArray(transfer.legs) ? transfer.legs.filter((l) => l?.destination) : [];
  if (transfer.destination === "mixed" || legs.length > 1) {
    const parts = (legs.length > 0 ? legs : [transfer as RefundTransferLeg]).map(formatLeg).filter(Boolean);
    return parts.length ? parts.join(" · ") : null;
  }

  const expected = transfer.expected_by
    ? new Date(transfer.expected_by).toLocaleString("en-US", {
        month: "short",
        day: "numeric",
        hour: "numeric",
        minute: "2-digit",
        hour12: true,
      })
    : null;

  if (transfer.status === "failed") {
    return transfer.failure_reason || "Refund transfer failed";
  }

  if (transfer.destination === "wallet" && transfer.status === "completed") {
    return "Refunded to your NetQwix wallet";
  }

  if (transfer.destination === "card") {
    if (transfer.status === "completed") {
      return "Refund sent to your card (5–10 business days)";
    }
    return "Refund to card processing…";
  }

  if (transfer.destination === "bank") {
    if (transfer.status === "completed") {
      return "Transfer to your bank completed";
    }
    return expected
      ? `Bank transfer expected by ${expected}`
      : "Bank transfer processing (within 24 hours)";
  }

  return null;
}
