import { useCallback, useEffect, useRef, useState } from "react";
import type { Socket } from "socket.io-client";

/** The server drops chat typing/read/delivered events past 40 per 10 s per socket, and the
 *  receiver's indicator expires after 5 s, so one TYPING every ~2.5 s is plenty (emitting on
 *  every keystroke starved the read/delivered events sharing that budget). */
const EMIT_EVERY_MS = 2500;
const SENDER_IDLE_MS = 3000;
const RECEIVER_EXPIRY_MS = 5000;

type Args = {
  socket: Socket | null;
  conversationId: string;
  currentUserId: string;
};

/**
 * Typing presence for one conversation: who is typing (any number of people, for groups) and
 * the throttled emitter for the local user.
 *
 * Receiver side expires each person after 5 s so a lost STOP_TYPING (dropped frame, sender
 * backgrounded mid-type) can't wedge the indicator.
 */
export function useTypingIndicator({ socket, conversationId, currentUserId }: Args) {
  const [typingIds, setTypingIds] = useState<string[]>([]);
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const idleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastEmit = useRef(0);

  useEffect(() => {
    if (!socket || !conversationId) return;
    const active = timers.current;

    const remove = (userId: string) => {
      const t = active.get(userId);
      if (t) clearTimeout(t);
      active.delete(userId);
      setTypingIds((prev) => (prev.includes(userId) ? prev.filter((id) => id !== userId) : prev));
    };
    const onTyping = (data: any) => {
      if (data?.conversationId !== conversationId) return;
      const userId = String(data?.userId ?? "");
      if (!userId || userId === currentUserId) return;
      const existing = active.get(userId);
      if (existing) clearTimeout(existing);
      active.set(userId, setTimeout(() => remove(userId), RECEIVER_EXPIRY_MS));
      setTypingIds((prev) => (prev.includes(userId) ? prev : [...prev, userId]));
    };
    const onStop = (data: any) => {
      if (data?.conversationId !== conversationId) return;
      remove(String(data?.userId ?? ""));
    };

    socket.on("CHAT_TYPING", onTyping);
    socket.on("CHAT_STOP_TYPING", onStop);
    return () => {
      socket.off("CHAT_TYPING", onTyping);
      socket.off("CHAT_STOP_TYPING", onStop);
      for (const t of active.values()) clearTimeout(t);
      active.clear();
      setTypingIds([]);
    };
  }, [socket, conversationId, currentUserId]);

  useEffect(
    () => () => {
      if (idleTimer.current) clearTimeout(idleTimer.current);
    },
    []
  );

  const emitTyping = useCallback(() => {
    if (!socket || !conversationId) return;
    const now = Date.now();
    if (now - lastEmit.current >= EMIT_EVERY_MS) {
      lastEmit.current = now;
      socket.emit("CHAT_TYPING", { conversationId, userId: currentUserId });
    }
    if (idleTimer.current) clearTimeout(idleTimer.current);
    idleTimer.current = setTimeout(() => {
      lastEmit.current = 0;
      socket.emit("CHAT_STOP_TYPING", { conversationId, userId: currentUserId });
    }, SENDER_IDLE_MS);
  }, [socket, conversationId, currentUserId]);

  /** Call on send / blur so the other side's indicator clears immediately. */
  const stopTyping = useCallback(() => {
    if (idleTimer.current) clearTimeout(idleTimer.current);
    idleTimer.current = null;
    lastEmit.current = 0;
    if (socket && conversationId) {
      socket.emit("CHAT_STOP_TYPING", { conversationId, userId: currentUserId });
    }
  }, [socket, conversationId, currentUserId]);

  return { typingIds, emitTyping, stopTyping };
}
