import { isActivelySpeaking } from "./speakingLevels";

/** What one person's voice indicator shows. Muted always wins over a stale level. */
export type VoiceTone = "muted" | "idle" | "speaking";
/** Who is talking right now — drives the chip's overall state. */
export type VoiceSummary = "none" | "me" | "peer" | "both";

export function voiceTone(muted: boolean, level: number): VoiceTone {
  if (muted) return "muted";
  return isActivelySpeaking(level) ? "speaking" : "idle";
}

export function voiceSummary(local: VoiceTone, remote: VoiceTone): VoiceSummary {
  const me = local === "speaking";
  const peer = remote === "speaking";
  if (me && peer) return "both";
  if (me) return "me";
  if (peer) return "peer";
  return "none";
}

export function voiceLabel(
  summary: VoiceSummary,
  local: VoiceTone,
  remote: VoiceTone,
  peerLabel: string
): string {
  const muted: string[] = [];
  if (local === "muted") muted.push("You are muted");
  if (remote === "muted") muted.push(`${peerLabel} is muted`);
  const talk =
    summary === "both"
      ? `You and ${peerLabel} are speaking`
      : summary === "me"
        ? "You are speaking"
        : summary === "peer"
          ? `${peerLabel} is speaking`
          : "No one is speaking";
  return [talk, ...muted].join(". ");
}
