import { fetch as expoFetch } from "expo/fetch";
import type { FetchRequestInit } from "expo/fetch";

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
    /* fall through — try init.body in caller */
  }
  return undefined;
}

/**
 * Axios's fetch adapter calls `fetch(new Request(url, init), fetchOptions)`. Expo's
 * `expo/fetch` only accepts a URL string and uses a native client — unwrap `Request`
 * so HTTPS hits the same stack as other Expo networking (often works when RN XHR
 * gets `ERR_NETWORK` against CDN/WAF‑locked APIs).
 *
 * Critical: when Request.arrayBuffer() reads empty on Hermes, fall back to `init.body`
 * (axios sometimes still has the payload there). Skipping that produced empty PUT/POST
 * bodies → API 400 "showAsOnline (boolean) is required" / push-token register failures.
 */
export async function expoFetchForAxios(
  input: string | URL | Request,
  init?: RequestInit
): Promise<Response> {
  if (typeof input === "string" || input instanceof URL) {
    return expoFetch(String(input), stripNonExpoInit(init)) as unknown as Promise<Response>;
  }

  const req = input as Request;
  let serialized = await materializeRequestBody(req);

  const headers = new Headers(req.headers);
  headers.delete("content-length");

  const base: FetchRequestInit = {
    method: req.method,
    headers,
    signal: req.signal,
    redirect: req.redirect,
    credentials: req.credentials === "include" ? "include" : "omit",
  };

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
    } else if (
      typeof FormData !== "undefined" &&
      initBody instanceof FormData
    ) {
      // FormData can't always be re-encoded here — pass through to expo.
      base.body = initBody as unknown as BodyInit;
      return expoFetch(req.url, base) as unknown as Promise<Response>;
    }
  }

  if (serialized !== undefined && serialized.byteLength > 0) {
    base.body = serialized as BodyInit;
  }

  return expoFetch(req.url, base) as unknown as Promise<Response>;
}

function stripNonExpoInit(init?: RequestInit): FetchRequestInit | undefined {
  if (!init) return undefined;
  const { duplex: _duplex, ...rest } = init as RequestInit & { duplex?: string };
  return rest as FetchRequestInit;
}
