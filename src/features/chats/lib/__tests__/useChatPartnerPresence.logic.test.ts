/**
 * Pure logic mirror of useChatPartnerPresence online derivation (jest-safe).
 */
function derivePartnerOnline(args: {
  enabled: boolean;
  pid: string;
  socketOnline: boolean;
  socketSaysOffline: boolean;
  seedOnline: boolean;
}): boolean {
  const { enabled, pid, socketOnline, socketSaysOffline, seedOnline } = args;
  if (!enabled || !pid) return false;
  if (socketOnline) return true;
  if (socketSaysOffline) return false;
  return seedOnline;
}

describe("useChatPartnerPresence online derivation", () => {
  it("prefers live socket over stale seed", () => {
    expect(
      derivePartnerOnline({
        enabled: true,
        pid: "u1",
        socketOnline: true,
        socketSaysOffline: false,
        seedOnline: false,
      })
    ).toBe(true);
  });

  it("uses seed when socket has not contradicted", () => {
    expect(
      derivePartnerOnline({
        enabled: true,
        pid: "u1",
        socketOnline: false,
        socketSaysOffline: false,
        seedOnline: true,
      })
    ).toBe(true);
  });

  it("socket offline delta clears seed online", () => {
    expect(
      derivePartnerOnline({
        enabled: true,
        pid: "u1",
        socketOnline: false,
        socketSaysOffline: true,
        seedOnline: true,
      })
    ).toBe(false);
  });
});
