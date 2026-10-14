import { useSyncExternalStore } from "react";

let activeConversationId: string | null = null;
const listeners = new Set<() => void>();

export function setActiveChatConversation(conversationId: string | null): void {
  if (activeConversationId === conversationId) return;
  activeConversationId = conversationId;
  listeners.forEach((l) => l());
}

export function getActiveChatConversation(): string | null {
  return activeConversationId;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Reactive: true while a chat thread is open (used to disable tab swipe in a thread). */
export function useIsChatThreadOpen(): boolean {
  return useSyncExternalStore(subscribe, () => activeConversationId != null, () => false);
}
