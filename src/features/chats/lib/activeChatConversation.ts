let activeConversationId: string | null = null;

export function setActiveChatConversation(conversationId: string | null): void {
  activeConversationId = conversationId;
}

export function getActiveChatConversation(): string | null {
  return activeConversationId;
}
