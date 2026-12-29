import axios, { type InternalAxiosRequestConfig } from "axios";
import { Platform } from "react-native";
import { API_BASE_URL } from "../config/env";
import { getBrowserLikeRequestHeaders } from "./browserRequestHeaders";
import { emitSessionExpired, emitUnauthorized } from "../lib/auth/sessionEvents";
import { emitLegalRecheck, LEGAL_RECONSENT_REQUIRED } from "../lib/legal/legalRecheckEvents";
import { isMaintenanceResponse } from "../features/system-states/hooks/useSystemStateFromError";
import { makeErrorBodyPlanSafe } from "../lib/locker/planRefusal";
import { assertCertificatePinningAllowed } from "../lib/security/certPinning";
import { getAccessToken, getSessionId } from "../features/auth/session/tokenStorage";
import { getClientSessionHeaders } from "../features/auth/session/clientSessionHeaders";
import { expoFetchForAxios } from "./expoFetchForAxios";
import {
  EXPO_FETCH_BODY_HEADER,
  serializeAxiosData,
  stashExpoFetchBody,
} from "./expoFetchBodyBridge";
import { logHttpErrorDebug, logHttpRequestDebug, logHttpResponseDebug } from "./httpDebug";
import { recordApiCall } from "../lib/apiCallTelemetry";
import {
  bearerFromAuthHeader,
  getAuthAxiosMeta,
  isAuthCredentialExchangePath,
  isAuthNoSignOutPath,
  isCloudflareEdgeStatus,
  isSoft401Path,
} from "./axiosAuthMeta";
import {
  isInAuthGracePeriod,
  isSigningOut,
  isSessionEndExpected,
} from "../lib/auth/authSessionGuard";
import { refreshAccessTokenResult } from "./authRefresh";
import { recordApiFailure } from "../lib/sentry";
import {
  capturePostHogException,
  getPostHogTracingHeaders,
} from "../lib/posthog";

function templateApiPath(url: string): string {
  const path = url.split("?")[0].replace(/^https?:\/\/[^/]+/, "");
  return path.replace(/[a-f0-9]{24}/gi, ":id").replace(/\/\d+(?=\/|$)/g, "/:n");
}

/** Short id sent as X-Request-Id; the API echoes it, tags its Sentry events with it and logs it. */
function newRequestId(): string {
  return `m-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * iOS: prefer Expo native fetch (RN XHR POST to the API often hangs forever —
 * login never hits the server). Opt out with EXPO_PUBLIC_USE_EXPO_FETCH=0.
 * Android keeps the default XHR stack unless EXPO_PUBLIC_USE_EXPO_FETCH=1.
 */
const useExpoNativeFetch =
  process.env.EXPO_PUBLIC_USE_EXPO_FETCH === "1" ||
  (Platform.OS === "ios" && process.env.EXPO_PUBLIC_USE_EXPO_FETCH !== "0");

/**
 * TLS + HTTP fingerprint that matches the production website (see browser devtools / curl).
 * Bare RN requests (no Origin / browser UA) are often dropped by edge WAFs → `ERR_NETWORK`
 * with no HTTP status even though curl and the web app work.
 */
const axiosDefaults = {
  baseURL: API_BASE_URL,
  timeout: 60_000,
  /** Expo native client does not support `same-origin` credentials the way browsers do. */
  withCredentials: false,
  headers: {
    ...getBrowserLikeRequestHeaders(),
    "Content-Type": "application/json",
    "Sec-Fetch-Dest": "empty",
    "Sec-Fetch-Mode": "cors",
    "Sec-Fetch-Site": "cross-site",
  },
} as const;

/** Set `EXPO_PUBLIC_USE_EXPO_FETCH=1` for Expo native fetch (TLS / some WAFs); leave unset for default RN networking. */
export const apiClient = axios.create(
  useExpoNativeFetch
    ? {
        ...axiosDefaults,
        adapter: "fetch" as const,
        env: { fetch: expoFetchForAxios },
      }
    : { ...axiosDefaults }
);

if (__DEV__) {
  // eslint-disable-next-line no-console
  console.log(
    `[nq-mobile] HTTP adapter = ${useExpoNativeFetch ? "expo-fetch" : "xhr"} (${Platform.OS})`
  );
}

apiClient.interceptors.request.use(async (config) => {
  if (!assertCertificatePinningAllowed()) {
    return Promise.reject(
      Object.assign(new Error("Secure connection unavailable. Update the app or contact support."), {
        code: "CERT_PINNING_BLOCKED",
      })
    );
  }
  config.headers["X-Request-Id"] = newRequestId();
  const exchangePath = isAuthCredentialExchangePath(config.url);
  if (!exchangePath) {
    const token = await getAccessToken();
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    const sessionId = await getSessionId();
    if (sessionId) {
      config.headers["X-NQ-Session-Id"] = sessionId;
    }
  } else {
    // Stale Bearer on /auth/login confuses intermediaries and can hang iOS.
    delete config.headers.Authorization;
    delete config.headers["X-NQ-Session-Id"];
  }
  Object.assign(
    config.headers,
    getClientSessionHeaders({
      rich: isAuthCredentialExchangePath(config.url),
    }),
    getPostHogTracingHeaders()
  );

  // Hermes/iOS: axios fetch adapter loses Request body; stash for expoFetchForAxios.
  if (useExpoNativeFetch && config.data != null) {
    const method = (config.method ?? "get").toUpperCase();
    if (method !== "GET" && method !== "HEAD") {
      const body = serializeAxiosData(config.data);
      if (body != null) {
        // Keep axios + Request in sync with what we stash (stringified JSON).
        if (typeof body === "string" && typeof config.data === "object") {
          config.data = body;
        }
        const id = stashExpoFetchBody(body);
        config.headers[EXPO_FETCH_BODY_HEADER] = id;
      }
    }
  }

  logHttpRequestDebug(config);
  if (__DEV__) {
    const method = (config.method ?? "get").toUpperCase();
    const url = `${config.baseURL ?? ""}${config.url ?? ""}`;
    recordApiCall(method, url);
  }
  return config;
});

apiClient.interceptors.response.use(
  (res) => {
    logHttpResponseDebug(res);
    return res;
  },
  async (error) => {
    logHttpErrorDebug(error);
    const config = error?.config as InternalAxiosRequestConfig | undefined;
    const meta = config ? getAuthAxiosMeta(config) : {};
    const status = error?.response?.status;

    if (config && isCloudflareEdgeStatus(status) && !meta._edgeRetried) {
      meta._edgeRetried = true;
      await new Promise((resolve) => setTimeout(resolve, 600));
      return apiClient.request(config);
    }

    if (config && status !== 401) {
      const method = (config.method ?? "get").toUpperCase();
      const requestId =
        (error?.response?.headers?.["x-request-id"] as string | undefined) ??
        (config.headers?.["X-Request-Id"] as string | undefined);
      recordApiFailure({
        method,
        url: config.url ?? "",
        status,
        requestId,
        message:
          typeof error?.response?.data?.error === "string"
            ? error.response.data.error
            : typeof error?.response?.data?.message === "string"
              ? error.response.data.message
              : undefined,
      });
      if (status && status >= 500) {
        const path = templateApiPath(config.url ?? "");
        capturePostHogException(new Error(`API ${status}: ${method} ${path}`), {
          api_status: status,
          request_id: requestId,
          method,
          path,
        });
      }
    }

    if (status === 401 && config) {
      error.isUnauthorized = true;
      const requestUrl = config.url ?? "";
      const sentToken = bearerFromAuthHeader(
        config.headers?.Authorization as string | undefined
      );
      const currentToken = await getAccessToken();
      // Sent with a token we no longer hold: replaced by a newer one, or removed at sign-out.
      const staleRequest = Boolean(sentToken) && sentToken !== currentToken;

      const skipSignOut =
        meta._skipAuthSignOut ||
        isAuthNoSignOutPath(requestUrl) ||
        isSoft401Path(requestUrl) ||
        staleRequest ||
        isSigningOut();

      // A refresh that met a 5xx or no network says nothing about the session.
      let refreshUnanswered = false;
      if (!skipSignOut && !meta._authRetried) {
        const refreshed = await refreshAccessTokenResult();
        if (refreshed === "ok") {
          meta._authRetried = true;
          config.headers.Authorization = `Bearer ${await getAccessToken()}`;
          return apiClient.request(config);
        }
        refreshUnanswered = refreshed === "failed";
      }

      if (!skipSignOut && !refreshUnanswered && !isInAuthGracePeriod() && !isSessionEndExpected()) {
        if (__DEV__) {
          // eslint-disable-next-line no-console
          console.warn("[auth] signing out after 401", requestUrl);
        }
        emitUnauthorized();
        emitSessionExpired();
      } else if (__DEV__ && status === 401) {
        // eslint-disable-next-line no-console
        console.warn("[auth] 401 ignored", requestUrl, {
          staleRequest,
          grace: isInAuthGracePeriod(),
          skipSignOut,
          refreshUnanswered,
        });
      }
    }

    if (isMaintenanceResponse(error)) {
      error.isMaintenance = true;
    }

    const body = error?.response?.data as
      | { reason_code?: string; pending_slugs?: unknown }
      | undefined;
    if (status === 409 && body?.reason_code === LEGAL_RECONSENT_REQUIRED) {
      error.isLegalReconsent = true;
      emitLegalRecheck(Array.isArray(body.pending_slugs) ? body.pending_slugs.map(String) : []);
    }
    makeErrorBodyPlanSafe(error?.response?.data);
    return Promise.reject(error);
  }
);
