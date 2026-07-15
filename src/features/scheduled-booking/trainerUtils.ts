export function trainerIdOf(trainer: Record<string, unknown> | null): string {
  if (!trainer) return "";
  const nested = trainer.userInfo as Record<string, unknown> | undefined;
  return String(trainer._id ?? trainer.id ?? nested?._id ?? nested?.id ?? "");
}

export function trainerNameOf(trainer: Record<string, unknown> | null): string {
  if (!trainer) return "Expert";
  return String(trainer.fullname ?? trainer.fullName ?? "Expert");
}

export function getTrainerField(trainer: Record<string, unknown> | null, ...keys: string[]): unknown {
  if (!trainer) return undefined;
  for (const k of keys) {
    if (trainer[k] != null) return trainer[k];
    const ui = trainer.userInfo as Record<string, unknown> | undefined;
    if (ui?.[k] != null) return ui[k];
    const ex = trainer.extraInfo as Record<string, unknown> | undefined;
    if (ex?.[k] != null) return ex[k];
    const uex = ui?.extraInfo as Record<string, unknown> | undefined;
    if (uex?.[k] != null) return uex[k];
  }
  return undefined;
}

export function trainerHourlyRate(trainer: Record<string, unknown> | null): number {
  return Number(getTrainerField(trainer, "hourly_rate") ?? 0);
}
