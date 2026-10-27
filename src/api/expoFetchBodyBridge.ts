/**
 * Axios's fetch adapter does `_fetch(new Request(url, { body }), fetchOptions)`.
 * On Hermes/iOS, `Request.arrayBuffer()` often returns empty while the payload
 * still existed on `config.data`. `fetchOptions` has no body, so our unwrap
 * could never recover it.
 *
 * Bridge: request interceptor stashes serialized body by id; expo fetch
 * unwrap peels the id header and restores the body before calling expo/fetch.
 */

const pending = new Map<string, BodyInit>();
let seq = 0;

export const EXPO_FETCH_BODY_HEADER = "X-NQ-Body-Id";

export function stashExpoFetchBody(body: BodyInit): string {
  const id = `${Date.now()}-${++seq}`;
  pending.set(id, body);
  return id;
}

export function takeExpoFetchBody(id: string | null | undefined): BodyInit | undefined {
  if (!id) return undefined;
  const body = pending.get(id);
  pending.delete(id);
  return body;
}

/** Serialize axios `config.data` into a BodyInit suitable for expo/fetch. */
export function serializeAxiosData(data: unknown): BodyInit | undefined {
  if (data == null) return undefined;
  if (typeof data === "string") return data;
  if (typeof FormData !== "undefined" && data instanceof FormData) return data;
  if (typeof URLSearchParams !== "undefined" && data instanceof URLSearchParams) {
    return data;
  }
  if (data instanceof Uint8Array) return data as unknown as BodyInit;
  if (data instanceof ArrayBuffer) return data;
  if (typeof Blob !== "undefined" && data instanceof Blob) return data;
  return JSON.stringify(data);
}
