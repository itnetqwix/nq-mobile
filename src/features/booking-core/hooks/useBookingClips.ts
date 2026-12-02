import { useQuery } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useState } from "react";
import { queryKeys } from "../../../lib/queryKeys";
import { fetchMyClipsForBooking } from "../../instant-lesson/instantLessonClipsApi";
import { MAX_CLIPS } from "../../instant-lesson/booking-wizard/constants";

/** Locker clips a trainee can attach to a booking (both wizards): query, selection and the MAX_CLIPS guard. */
export function useBookingClips(visible: boolean, initialClipIds?: readonly string[]) {
  const [selectedClipIds, setSelectedClipIds] = useState<string[]>([]);
  const initialKey = (initialClipIds ?? []).join(",");

  // Pre-selected from the "Book" button on a clip; the trainee can still change them.
  useEffect(() => {
    if (visible && initialKey) {
      setSelectedClipIds(initialKey.split(",").slice(0, MAX_CLIPS));
    }
  }, [visible, initialKey]);

  const clipsQuery = useQuery({
    queryKey: queryKeys.instant.wizardClips,
    queryFn: fetchMyClipsForBooking,
    // Locker loads on open so the clips section renders without a spinner.
    enabled: visible,
    staleTime: 30_000,
  });

  const flatClips = clipsQuery.data ?? [];

  // Drop pre-selected clips that were deleted or are no longer visible.
  useEffect(() => {
    const data = clipsQuery.data;
    if (!data) return;
    const known = new Set(data.map((c) => String(c._id)));
    setSelectedClipIds((prev) => {
      const next = prev.filter((id) => known.has(id));
      return next.length === prev.length ? prev : next;
    });
  }, [clipsQuery.data]);
  const selectedClips = useMemo(
    () => flatClips.filter((clip) => selectedClipIds.includes(String(clip._id))),
    [flatClips, selectedClipIds]
  );

  const toggleClip = useCallback((id: string) => {
    setSelectedClipIds((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      // WizardStepClips shows the limit notice inline; this is the state guard.
      if (prev.length >= MAX_CLIPS) return prev;
      return [...prev, id];
    });
  }, []);

  const resetClips = useCallback(() => setSelectedClipIds([]), []);

  return { selectedClipIds, clipsQuery, flatClips, selectedClips, toggleClip, resetClips };
}
