import { fetch as expoFetch } from "expo/fetch";
import type { FetchRequestInit } from "expo/fetch";
import {
  EXPO_FETCH_BODY_HEADER,
  takeExpoFetchBody,
} from "./expoFetchBodyBridge";

/**
 * Turn a fetch BodyInit into bytes. Prefer this over Request.clone().text() —
 * on Hermes/iOS the clone stream can read empty while axios still had `config.data`.
 */
async function bodyInitToBytes(body: BodyInit): Promise<Uint8Array | undefined> {
  if (typeof body === "string") {
    return body.length > 0 ? new TextEncoder().encode(body) : undefined;
  }
  if (body instanceof Uint8Array) {
    return body.byteLength > 0 ? body : undefined;
  }
  if (body instanceof ArrayBuffer) {
    return body.byteLength > 0 ? new Uint8Array(body) : undefined;
  }
  if (typeof Blob !== "undefined" && body instanceof Blob) {
    const ab = await body.arrayBuffer();
    return ab.byteLength > 0 ? new Uint8Array(ab) : undefined;
  }
  if (typeof URLSearchParams !== "undefined" && body instanceof URLSearchParams) {
    const s = body.toString();
    return s.length > 0 ? new TextEncoder().encode(s) : undefined;
  }
  // FormData / ReadableStream — leave to expo fetch via original body.
  return undefined;
}

/**
 * Turn the axios-built `Request` body into bytes once.
 */
async function materializeRequestBody(req: Request): Promise<Uint8Array | undefined> {
  if (req.body == null) return undefined;
  const method = (req.method || "GET").toUpperCase();
  if (method === "GET" || method === "HEAD") return undefined;

  try {
    const ab = await req.arrayBuffer();
    if (ab.byteLength > 0) return new Uint8Array(ab);
  } catch {
    /* fall through — try stashed / init.body in caller */
  }
  return undefined;
}

/**
 * Axios's fetch adapter calls `fetch(new Request(url, { body }), fetchOptions)`.
 * Expo's `expo/fetch` only accepts a URL string — unwrap `Request`.
 *
 * Critical: on Hermes, `Request.arrayBuffer()` often returns empty and axios
 * does not put `body` on the second `fetchOptions` arg. We recover via
 * {@link takeExpoFetchBody} (stashed from the axios request interceptor).
 * Without that, PUT/POST hit the API as `{}` → 400s like
 * "showAsOnline (boolean) is required" / push-token "token and deviceId are required".
 */
export async function expoFetchForAxios(
  input: string | URL | Request,
  init?: RequestInit
): Promise<Response> {
  if (typeof input === "string" || input instanceof URL) {
    const fromInit = init ? stripNonExpoInit(init) : undefined;
    // String URL path (rare with axios fetch adapter) — still honor stash if header set.
    if (fromInit?.headers) {
      const h = new Headers(fromInit.headers as HeadersInit);
      const id = h.get(EXPO_FETCH_BODY_HEADER);
      if (id) {
        h.delete(EXPO_FETCH_BODY_HEADER);
        const stashed = takeExpoFetchBody(id);
        if (stashed != null) {
          return expoFetch(String(input), {
            ...fromInit,
            headers: h,
            body: stashed,
          }) as unknown as Promise<Response>;
        }
      }
    }
    return expoFetch(String(input), fromInit) as unknown as Promise<Response>;
  }

  const req = input as Request;
  const headers = new Headers(req.headers);
  headers.delete("content-length");

  const stashId = headers.get(EXPO_FETCH_BODY_HEADER);
  if (stashId) {
    headers.delete(EXPO_FETCH_BODY_HEADER);
  }
  const stashed = takeExpoFetchBody(stashId);

  const base: FetchRequestInit = {
    method: req.method,
    headers,
    signal: req.signal,
    redirect: req.redirect,
    credentials: req.credentials === "include" ? "include" : "omit",
  };

  if (stashed != null) {
    if (typeof FormData !== "undefined" && stashed instanceof FormData) {
      base.body = stashed as unknown as BodyInit;
      return expoFetch(req.url, base) as unknown as Promise<Response>;
    }
    const fromStash = await bodyInitToBytes(stashed);
    if (fromStash && fromStash.byteLength > 0) {
      base.body = fromStash as BodyInit;
      return expoFetch(req.url, base) as unknown as Promise<Response>;
    }
    // Non-byte body types (or empty string) — pass through.
    base.body = stashed as unknown as BodyInit;
    return expoFetch(req.url, base) as unknown as Promise<Response>;
  }

  let serialized = await materializeRequestBody(req);

  const extra = stripNonExpoInit(init);
  let initBody: BodyInit | undefined;
  if (extra) {
    for (const [key, value] of Object.entries(extra)) {
      if (key === "duplex") continue;
      if (key === "body") {
        initBody = value as BodyInit | undefined;
        continue;
      }
      if (value !== undefined) {
        (base as Record<string, unknown>)[key] = value;
      }
    }
  }

  if ((serialized == null || serialized.byteLength === 0) && initBody != null) {
    const fromInit = await bodyInitToBytes(initBody);
    if (fromInit && fromInit.byteLength > 0) {
      serialized = fromInit;
    } else if (typeof FormData !== "undefined" && initBody instanceof FormData) {
      base.body = initBody as unknown as BodyInit;
      return expoFetch(req.url, base) as unknown as Promise<Response>;
    }
  }

  if (serialized !== undefined && serialized.byteLength > 0) {
    base.body = serialized as BodyInit;
  } else if (__DEV__) {
    const method = (req.method || "GET").toUpperCase();
    // DELETE/GET/HEAD/OPTIONS commonly have no body — warn only when a body
    // was expected (PUT/POST/PATCH) and Hermes likely dropped it.
    if (method === "PUT" || method === "POST" || method === "PATCH") {
      // eslint-disable-next-line no-console
      console.warn("[expoFetch] empty body for", method, req.url);
    }
  }

  return expoFetch(req.url, base) as unknown as Promise<Response>;
}

function stripNonExpoInit(init?: RequestInit): FetchRequestInit | undefined {
  if (!init) return undefined;
  const { duplex: _duplex, ...rest } = init as RequestInit & { duplex?: string };
  return rest as FetchRequestInit;
}
