export const AccountType = {
  TRAINER: "Trainer",
  TRAINEE: "Trainee",
} as const;

export type AccountTypeValue = (typeof AccountType)[keyof typeof AccountType];

/**
 * Clips only ever land in an enthusiast's locker — an expert uploads for a
 * trainee, a trainee uploads for another trainee, nobody uploads to an expert.
 * Mirrors the backend `clipRecipientPolicy` guard.
 */
export function canReceiveClipUploads(accountType: unknown): boolean {
  return accountType === AccountType.TRAINEE;
}
