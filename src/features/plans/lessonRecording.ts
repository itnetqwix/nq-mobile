/**
 * Recording follows the higher plan of the two participants, so a Free user's lesson may
 * already have been recorded. Only pitch recording when this lesson truly was not.
 * `declined` / `failed` / `pending_consent` are not plan problems, so they never qualify.
 */
export function lessonWasUnrecorded(recordingStatus: unknown): boolean {
  return recordingStatus == null || recordingStatus === "off";
}
