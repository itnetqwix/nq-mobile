import { useCallback, useEffect, useRef, useState } from "react";
import {
  decryptChatPayload,
  encryptChatPayload,
  isEncryptedChatContent,
  loadOrCreateLocalChatKeys,
  publicKeyFromBase64,
} from "../crypto/chatEncryption";
import {
  fetchPartnerChatKeyHistory,
  fetchPartnerChatPublicKey,
  registerMyChatPublicKey,
} from "../crypto/chatKeysApi";

/** Replaced partner keys already fetched, so a reopened chat reads at once. Public keys only. */
const previousKeysByPartner = new Map<string, Uint8Array[]>();

const parseKeys = (keys: string[]): Uint8Array[] =>
  keys.map(publicKeyFromBase64).filter((key): key is Uint8Array => key !== null);

export function useChatE2E(partnerUserId: string | undefined) {
  const [ready, setReady] = useState(false);
  const [canEncrypt, setCanEncrypt] = useState(false);
  const [initFailed, setInitFailed] = useState(false);
  const keysRef = useRef<Awaited<ReturnType<typeof loadOrCreateLocalChatKeys>> | null>(null);
  const partnerPubRef = useRef<Uint8Array | null>(null);
  const [previousKeys, setPreviousKeys] = useState<Uint8Array[]>([]);
  // Messages no known key opens: each may trigger one look at the partner's key history.
  const unopenedRef = useRef(new Set<string>());
  const askedForRef = useRef(new Set<string>());
  const askingRef = useRef(false);

  useEffect(() => {
    let cancelled = false;
    setReady(false);
    setCanEncrypt(false);
    setInitFailed(false);
    setPreviousKeys((partnerUserId && previousKeysByPartner.get(partnerUserId)) || []);
    partnerPubRef.current = null;
    unopenedRef.current.clear();
    askedForRef.current.clear();
    askingRef.current = false;
    void (async () => {
      try {
        const keys = await loadOrCreateLocalChatKeys();
        keysRef.current = keys;
        await registerMyChatPublicKey();
        let partnerPub: Uint8Array | null = null;
        if (partnerUserId) {
          const pkB64 = await fetchPartnerChatPublicKey(partnerUserId);
          partnerPub = pkB64 ? publicKeyFromBase64(pkB64) : null;
        }
        partnerPubRef.current = partnerPub;
        if (!cancelled) {
          setCanEncrypt(Boolean(partnerPub));
          setReady(true);
        }
      } catch {
        if (!cancelled) {
          setCanEncrypt(false);
          setReady(true);
          setInitFailed(true);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [partnerUserId]);

  // After a render: decryption happens during render, so it can only note what it could not open.
  useEffect(() => {
    if (!partnerUserId || !ready || askingRef.current) return;
    const fresh = [...unopenedRef.current].filter((c) => !askedForRef.current.has(c));
    if (!fresh.length) return;
    fresh.forEach((c) => askedForRef.current.add(c));
    askingRef.current = true;
    const asked = askedForRef.current;
    void fetchPartnerChatKeyHistory(partnerUserId).then((history) => {
      // The chat was closed or switched to someone else meanwhile.
      if (askedForRef.current !== asked || !asked.has(fresh[0])) return;
      askingRef.current = false;
      if (!history) return;
      // The partner may have changed phone while this chat was open.
      const current = history.current ? publicKeyFromBase64(history.current) : null;
      if (current) {
        partnerPubRef.current = current;
        setCanEncrypt(true);
      }
      const older = parseKeys(history.previous);
      previousKeysByPartner.set(partnerUserId, older);
      setPreviousKeys(older);
    });
  });

  const encryptForSend = useCallback(
    (plaintext: string): string => {
      const keys = keysRef.current;
      const their = partnerPubRef.current;
      if (!keys || !their) return plaintext;
      return encryptChatPayload(plaintext, keys.secretKey, their);
    },
    []
  );

  const decryptForDisplay = useCallback(
    (content: string): string => {
      if (!isEncryptedChatContent(content)) return content;
      const keys = keysRef.current;
      const their = partnerPubRef.current;
      if (!keys) return "Message";
      for (const key of their ? [their, ...previousKeys] : previousKeys) {
        const opened = decryptChatPayload(content, keys.secretKey, key);
        if (opened !== null) {
          unopenedRef.current.delete(content);
          return opened;
        }
      }
      unopenedRef.current.add(content);
      return their ? "This message can't be shown" : "Message";
    },
    // `ready` so messages already on screen are read again once the keys have arrived.
    [previousKeys, ready]
  );

  const e2eUnavailable =
    Boolean(partnerUserId) &&
    ready &&
    (initFailed || !canEncrypt);

  return {
    ready,
    canEncrypt,
    initFailed,
    encryptForSend,
    decryptForDisplay,
    isE2EActive: canEncrypt,
    e2eUnavailable,
  };
}
