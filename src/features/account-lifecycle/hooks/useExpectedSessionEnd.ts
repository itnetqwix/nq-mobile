/**
 * For account actions after which the server revokes every session (deletion, pause).
 * A request still polling then gets 401, which must not replace the confirmation screen
 * with "session expired". The hold lasts from the request until this screen has signed out.
 */

import { useNavigation } from "@react-navigation/native";
import { useCallback, useEffect, useRef } from "react";
import { expectSessionEnd } from "../../../lib/auth/authSessionGuard";
import { useAuth } from "../../auth/context/AuthContext";

export function useExpectedSessionEnd() {
  const { signOut } = useAuth();
  const navigation = useNavigation();
  const signOutRef = useRef(signOut);
  signOutRef.current = signOut;
  const release = useRef<(() => void) | null>(null);
  const ended = useRef(false);
  const mounted = useRef(true);

  /** Signs out once the session has ended. Does nothing before that. */
  const finish = useCallback(() => {
    const done = release.current;
    if (!ended.current || !done) return;
    release.current = null;
    void Promise.resolve(signOutRef.current()).finally(done);
  }, []);

  // Leaving the confirmation any other way than its button still signs out.
  useEffect(() => navigation.addListener("blur", finish), [navigation, finish]);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      finish();
    };
  }, [finish]);

  /** Runs the request that ends the session. */
  const run = useCallback(
    async <T,>(request: () => Promise<T>): Promise<T> => {
      const done = expectSessionEnd();
      release.current = done;
      try {
        const result = await request();
        ended.current = true;
        // The screen closed while the answer was on its way.
        if (!mounted.current) finish();
        return result;
      } catch (err) {
        release.current = null;
        done();
        throw err;
      }
    },
    [finish]
  );

  return { run, finish };
}
