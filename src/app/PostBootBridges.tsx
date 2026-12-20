import React, { useEffect, useState } from "react";
import { PushNotificationBridge } from "../features/notifications/PushNotificationBridge";
import { InstantLessonCallKeepBridge } from "../features/instant-lesson/InstantLessonCallKeepBridge";
import { TrainerOnlinePresenceBridge } from "../features/instant-lesson/TrainerOnlinePresenceBridge";
import { SessionLifecycleBridge } from "../features/sessions/SessionLifecycleBridge";
import { CmsLiveRefreshBridge } from "../features/content/CmsLiveRefreshBridge";
import { PendingPaymentResumeBridge } from "../features/payments/PendingPaymentResumeBridge";
import { CoachMarkOverlay } from "../features/onboarding";
import { RecordingUploadPill } from "../features/calling/components/RecordingUploadPill";
import { AffiliateLinkBridge } from "../features/referral/AffiliateLinkBridge";
import { ShareIntentBridge } from "../features/share-intent/ShareIntentBridge";
import { ZizzyHost } from "../features/ai/ZizzyHost";
import { startNetInfoListener } from "../lib/network/netInfoBootstrap";

/**
 * Native bridges that are not needed for the first paint — mount after the
 * splash hands off to navigation to reduce cold-start crash risk on device.
 */
export function PostBootBridges() {
  const [ready, setReady] = useState(false);

  useEffect(() => {
    // InteractionManager was removed in RN 0.88: wait two frames after paint instead.
    let cancelled = false;
    let inner: number | undefined;
    const outer = requestAnimationFrame(() => {
      inner = requestAnimationFrame(() => {
        if (!cancelled) setReady(true);
      });
    });
    const backup = setTimeout(() => setReady(true), 600);
    return () => {
      cancelled = true;
      cancelAnimationFrame(outer);
      if (inner !== undefined) cancelAnimationFrame(inner);
      clearTimeout(backup);
    };
  }, []);

  useEffect(() => {
    if (!ready) return;
    return startNetInfoListener();
  }, [ready]);

  if (!ready) return null;

  return (
    <>
      <PushNotificationBridge />
      <InstantLessonCallKeepBridge />
      <TrainerOnlinePresenceBridge />
      <SessionLifecycleBridge />
      <CmsLiveRefreshBridge />
      <PendingPaymentResumeBridge />
      <CoachMarkOverlay />
      <RecordingUploadPill host="global" />
      <ZizzyHost host="global" />
      <ShareIntentBridge />
      <AffiliateLinkBridge />
    </>
  );
}
