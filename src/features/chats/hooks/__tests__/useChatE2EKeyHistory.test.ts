import React from "react";
import TestRenderer, { act } from "react-test-renderer";

/**
 * A partner who moved to a new phone has a new key, and messages from before only open with the
 * old one. The server now keeps replaced keys; older servers answer 404 to that question.
 */

const mockStore = new Map<string, string>();
jest.mock("expo-secure-store", () => ({
  getItemAsync: async (key: string) => mockStore.get(key) ?? null,
  setItemAsync: async (key: string, value: string) => void mockStore.set(key, value),
}));

const mockGet = jest.fn();
jest.mock("../../../../api/client", () => ({
  apiClient: { get: (url: string) => mockGet(url), put: async () => ({ data: {} }) },
}));
jest.mock("../../../../config/apiRoutes", () => ({
  API_ROUTES: {
    user: {
      chatPublicKeyMe: "/user/me/chat-public-key",
      chatPublicKey: (id: string) => `/user/${id}/chat-public-key`,
      chatPublicKeys: (id: string) => `/user/${id}/chat-public-keys`,
    },
  },
}));

import {
  encryptChatPayload,
  generateChatKeyPair,
  loadOrCreateLocalChatKeys,
  publicKeyToBase64,
  type ChatKeyPair,
} from "../../crypto/chatEncryption";
import { useChatE2E } from "../useChatE2E";

let mine: ChatKeyPair;
const oldPartner = generateChatKeyPair();
const newPartner = generateChatKeyPair();
const newerPartner = generateChatKeyPair();

/** What the partner's phone holding `keys` would send to this phone. */
const fromPartner = (text: string, keys: ChatKeyPair) =>
  encryptChatPayload(text, keys.secretKey, mine.publicKey);

function server(history: { publicKey: string; previousKeys: ChatKeyPair[] } | "missing") {
  mockGet.mockImplementation(async (url: string) => {
    if (url.endsWith("/chat-public-key")) {
      return { data: { data: { publicKey: publicKeyToBase64(newPartner.publicKey) } } };
    }
    if (history === "missing") throw Object.assign(new Error("Not found"), { response: { status: 404 } });
    return {
      data: {
        data: {
          publicKey: history.publicKey,
          previousKeys: history.previousKeys.map((k) => ({
            publicKey: publicKeyToBase64(k.publicKey),
            replacedAt: "2026-12-01T00:00:00.000Z",
          })),
        },
      },
    };
  });
}

const historyRequests = () => mockGet.mock.calls.filter(([url]) => url.endsWith("/chat-public-keys")).length;

function Room({ partnerId, contents }: { partnerId: string; contents: string[] }) {
  const { decryptForDisplay, ready } = useChatE2E(partnerId);
  return React.createElement("Messages", {
    shown: ready ? contents.map(decryptForDisplay) : [],
  });
}

async function open(partnerId: string, contents: string[]) {
  let root!: TestRenderer.ReactTestRenderer;
  await act(async () => {
    root = TestRenderer.create(React.createElement(Room, { partnerId, contents }));
  });
  // Let the key requests, and any they lead to, settle.
  for (let i = 0; i < 3; i += 1) await act(async () => new Promise((r) => setTimeout(r, 0)));
  const shown = () => root.root.findByType("Messages" as never).props.shown as string[];
  const update = async (next: string[]) => {
    await act(async () => root.update(React.createElement(Room, { partnerId, contents: next })));
    for (let i = 0; i < 3; i += 1) await act(async () => new Promise((r) => setTimeout(r, 0)));
  };
  return { shown, update, root };
}

beforeAll(async () => {
  mine = await loadOrCreateLocalChatKeys();
});

beforeEach(() => mockGet.mockReset());

describe("chat messages sealed with a key the partner has replaced", () => {
  it("opens them with the partner's previous keys", async () => {
    server({ publicKey: publicKeyToBase64(newPartner.publicKey), previousKeys: [oldPartner] });
    const room = await open("partner-1", [fromPartner("see you at 5", oldPartner), "plain note"]);
    expect(room.shown()).toEqual(["see you at 5", "plain note"]);
    expect(historyRequests()).toBe(1);
  });

  it("does not ask for old keys when the current one opens everything", async () => {
    server({ publicKey: publicKeyToBase64(newPartner.publicKey), previousKeys: [oldPartner] });
    const room = await open("partner-2", [fromPartner("hello", newPartner)]);
    expect(room.shown()).toEqual(["hello"]);
    expect(historyRequests()).toBe(0);
  });

  it("opens a message from a key the partner switched to while the chat was open", async () => {
    server({ publicKey: publicKeyToBase64(newerPartner.publicKey), previousKeys: [newPartner] });
    const first = fromPartner("before", newPartner);
    const room = await open("partner-3", [first]);
    await room.update([first, fromPartner("from the new phone", newerPartner)]);
    expect(room.shown()).toEqual(["before", "from the new phone"]);
  });

  it("stays as before against a server without key history, asking only once", async () => {
    server("missing");
    const sealed = fromPartner("lost", oldPartner);
    const room = await open("partner-4", [sealed]);
    await room.update([sealed]);
    expect(room.shown()).toEqual(["This message can't be shown"]);
    expect(historyRequests()).toBe(1);
  });

  it("reads messages that were on screen before the keys arrived, as the chat room keeps them", async () => {
    server({ publicKey: publicKeyToBase64(newPartner.publicKey), previousKeys: [oldPartner] });
    const contents = [fromPartner("already here", newPartner)];
    function Cached() {
      const { decryptForDisplay } = useChatE2E("partner-6");
      // The room only recomputes its rows when the messages or this function change.
      const shown = React.useMemo(() => contents.map(decryptForDisplay), [decryptForDisplay]);
      return React.createElement("Messages", { shown });
    }
    let root!: TestRenderer.ReactTestRenderer;
    await act(async () => {
      root = TestRenderer.create(React.createElement(Cached));
    });
    for (let i = 0; i < 3; i += 1) await act(async () => new Promise((r) => setTimeout(r, 0)));
    expect(root.root.findByType("Messages" as never).props.shown).toEqual(["already here"]);
    expect(historyRequests()).toBe(0);
  });

  it("keeps the old keys for the next time the chat is opened", async () => {
    server({ publicKey: publicKeyToBase64(newPartner.publicKey), previousKeys: [oldPartner] });
    const sealed = fromPartner("kept", oldPartner);
    (await open("partner-5", [sealed])).root.unmount();
    mockGet.mockClear();
    const again = await open("partner-5", [sealed]);
    expect(again.shown()).toEqual(["kept"]);
    expect(historyRequests()).toBe(0);
  });
});
