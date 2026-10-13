/**
 * A recovery trigger (foreground, socket back, network back) can land while a rebuild is already
 * running or inside the min-gap. Those used to be dropped; they are retried once the guard opens,
 * unless the connection came back on its own in the meantime.
 */
export function shouldRetryDroppedReconnect(connectionState: string | undefined | null): boolean {
  return connectionState !== "connected";
}
