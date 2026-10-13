import { createContext } from "react";

/**
 * Whether the remote participant is in the lesson but their video hasn't started yet.
 * Provided once by MeetingSurface so every tile showing the peer (stage, PIP, clip-mode
 * strip, live focus) can show its own loader without threading a prop through each.
 */
export type RemoteVideoState = {
  peerId: string;
  connecting: boolean;
};

export const RemoteVideoStateContext = createContext<RemoteVideoState>({
  peerId: "",
  connecting: false,
});
