import { create } from "zustand";
import type { ZizzyScreenId } from "./zizzyScreens";

type ZizzyState = {
  /** Call-panel overlay open (live lesson / lobby only). */
  open: boolean;
  /** Root-stack AIAssistant route focused. */
  stackOpen: boolean;
  hidden: boolean;
  navScreen: ZizzyScreenId;
  threadOpen: boolean;
  meetingHosts: number;
  avoid: Record<string, number>;
  /** Screens whose own button sits where the floating one would be. */
  covered: Record<string, boolean>;
  setCovered: (key: string, on: boolean) => void;
  setOpen: (open: boolean) => void;
  setStackOpen: (stackOpen: boolean) => void;
  setHidden: (hidden: boolean) => void;
  setNavScreen: (screen: ZizzyScreenId) => void;
  setThreadOpen: (open: boolean) => void;
  addMeetingHost: () => void;
  removeMeetingHost: () => void;
  setAvoid: (key: string, px: number) => void;
  clearAvoid: (key: string) => void;
};

export const useZizzyStore = create<ZizzyState>((set) => ({
  open: false,
  stackOpen: false,
  hidden: false,
  navScreen: "locker",
  threadOpen: false,
  meetingHosts: 0,
  avoid: {},
  covered: {},
  setCovered: (key, on) => set((s) => ({ covered: { ...s.covered, [key]: on } })),
  setOpen: (open) => set({ open }),
  setStackOpen: (stackOpen) => set({ stackOpen }),
  setHidden: (hidden) => set({ hidden }),
  setNavScreen: (navScreen) => set({ navScreen }),
  setThreadOpen: (threadOpen) => set({ threadOpen }),
  addMeetingHost: () => set((s) => ({ meetingHosts: s.meetingHosts + 1 })),
  removeMeetingHost: () => set((s) => ({ meetingHosts: Math.max(0, s.meetingHosts - 1) })),
  setAvoid: (key, px) =>
    set((s) => {
      if (px <= 0) {
        if (!(key in s.avoid)) return s;
        const next = { ...s.avoid };
        delete next[key];
        return { avoid: next };
      }
      if (s.avoid[key] === px) return s;
      return { avoid: { ...s.avoid, [key]: px } };
    }),
  clearAvoid: (key) =>
    set((s) => {
      if (!(key in s.avoid)) return s;
      const next = { ...s.avoid };
      delete next[key];
      return { avoid: next };
    }),
}));

export function zizzyAvoidBottom(avoid: Record<string, number>): number {
  let max = 0;
  for (const v of Object.values(avoid)) if (v > max) max = v;
  return max;
}
