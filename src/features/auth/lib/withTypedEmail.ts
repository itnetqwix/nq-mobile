/** The HTTP status of a refused request, however the transport wrapped it. */
function statusOf(e: unknown): number | undefined {
  const error = e as { status?: number; response?: { status?: number }; cause?: { status?: number } };
  return error?.status ?? error?.response?.status ?? error?.cause?.status;
}

/**
 * Addresses are sent as typed, because the server accepts any capitals. Servers before that
 * matched exactly, with most accounts stored in lower case, so a refusal (400) of an address
 * with capitals is tried once more that way.
 */
export async function withTypedEmail<T>(typed: string, send: (email: string) => Promise<T>): Promise<T> {
  const email = typed.trim();
  try {
    return await send(email);
  } catch (e) {
    const lower = email.toLowerCase();
    if (lower === email || statusOf(e) !== 400) throw e;
    return send(lower);
  }
}
