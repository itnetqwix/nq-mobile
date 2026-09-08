import AsyncStorage from "@react-native-async-storage/async-storage";

const messagePinKey = (conversationId: string) =>
  `@netqwix:chat.pinnedMsg.collapsed:${conversationId}`;

export async function getPinnedMessageCollapsed(
  conversationId: string
): Promise<boolean> {
  try {
    const v = await AsyncStorage.getItem(messagePinKey(conversationId));
    return v === "1";
  } catch {
    return false;
  }
}

export async function setPinnedMessageCollapsed(
  conversationId: string,
  collapsed: boolean
): Promise<void> {
  try {
    await AsyncStorage.setItem(messagePinKey(conversationId), collapsed ? "1" : "0");
  } catch {
    /** ignore */
  }
}
