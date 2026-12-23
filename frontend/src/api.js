const BASE_URL = import.meta.env.VITE_API_BASE_URL || window.location.origin;
const AUTH_KEY = "pharmasafe:auth:v3";
const TOKEN_KEY = "pharmasafe:access-token:v1";
const OFFLINE_TOKEN = "offline-clinical-token";
const SKIP_REFRESH_PATHS = ["/api/auth/login", "/api/auth/signup", "/api/auth/refresh", "/api/auth/logout"];

let inflightRefreshPromise = null;

function readStoredToken() {
  if (typeof window === "undefined" || !window.localStorage) {
    return "";
  }
  try {
    return window.localStorage.getItem(TOKEN_KEY) || "";
  } catch {
    return "";
  }
}

function getEffectiveToken(token) {
  let effectiveToken = token;
  if (!effectiveToken) {
    effectiveToken = readStoredToken();
  }
  if (!effectiveToken || effectiveToken === OFFLINE_TOKEN) {
    return "";
  }
  return effectiveToken;
}

export function getJwtExpiryMs(jwtToken) {
  if (!jwtToken || typeof jwtToken !== "string") return null;
  const parts = jwtToken.split(".");
  if (parts.length !== 3) return null;
  try {
    const payload = JSON.parse(atob(parts[1].replace(/-/g, "+").replace(/_/g, "/")));
    if (typeof payload?.exp === "number" && Number.isFinite(payload.exp)) {
      return payload.exp * 1000;
    }
  } catch {
    return null;
  }
  return null;
}

function isJwtExpiringSoon(jwtToken, skewMs = 15000) {
  const expMs = getJwtExpiryMs(jwtToken);
  if (expMs == null) return false;
  return expMs <= Date.now() + skewMs;
}

function notifySessionExpired() {
  if (typeof window !== "undefined") {
    try {
      window.localStorage?.removeItem(TOKEN_KEY);
      window.localStorage?.removeItem(AUTH_KEY);
    } catch (err) {
      void err;
    }
    if (typeof window.dispatchEvent === "function" && typeof CustomEvent === "function") {
      window.dispatchEvent(new CustomEvent("pharmasafe:session-expired"));
    }
  }
}

export async function refreshAccessToken() {
  if (inflightRefreshPromise) {
    return inflightRefreshPromise;
  }
  inflightRefreshPromise = (async () => {
    try {
      const res = await fetch(`${BASE_URL}/api/auth/refresh`, {
        method: "POST",
        credentials: "include",
      });
      if (!res.ok) {
        if (res.status === 401 || res.status === 403) {
          notifySessionExpired();
        }
        return "";
      }
      const data = await res.json();
      const nextToken = typeof data?.access_token === "string" ? data.access_token.trim() : "";
      if (!nextToken) {
        return "";
      }
      if (typeof window !== "undefined") {
        try {
          window.localStorage?.setItem(TOKEN_KEY, nextToken);
        } catch (err) {
          void err;
        }
        if (typeof window.dispatchEvent === "function" && typeof CustomEvent === "function") {
          window.dispatchEvent(new CustomEvent("pharmasafe:token-refreshed", { detail: { access_token: nextToken } }));
        }
      }
      return nextToken;
    } catch {
      return "";
    } finally {
      inflightRefreshPromise = null;
    }
  })();
  return inflightRefreshPromise;
}

export const authHeaders = (token, headers = {}) => {
  const effectiveToken = getEffectiveToken(token);
  return {
    ...headers,
    ...(effectiveToken ? { Authorization: "Bearer " + effectiveToken } : {}),
  };
};

export const apiFetch = async (path, options = {}, token) => {
  const storedBefore = readStoredToken();
  let effectiveToken = getEffectiveToken(token);
  const allowRefresh =
    Boolean(effectiveToken)
    && storedBefore !== OFFLINE_TOKEN
    && !SKIP_REFRESH_PATHS.some((prefix) => String(path || "").startsWith(prefix));

  if (allowRefresh && isJwtExpiringSoon(effectiveToken)) {
    const refreshed = await refreshAccessToken();
    if (refreshed) {
      effectiveToken = refreshed;
    }
  }

  let response = await fetch(`${BASE_URL}${path}`, {
    ...options,
    credentials: "include",
    headers: authHeaders(effectiveToken, options.headers || {}),
  });

  if (response.status === 401 && allowRefresh) {
    const refreshed = await refreshAccessToken();
    if (refreshed && refreshed !== effectiveToken) {
      response = await fetch(`${BASE_URL}${path}`, {
        ...options,
        credentials: "include",
        headers: authHeaders(refreshed, options.headers || {}),
      });
    }
  }

  return response;
};

export async function parseApiError(res, fallbackMessage = "Request failed.") {
  const headerReqId =
    res?.headers?.get?.("X-Request-Id") || res?.headers?.get?.("x-request-id") || "";
  try {
    const data = await res.json();
    const rawDetail = data?.detail;
    let rawMessage = fallbackMessage;
    let code = "";
    let action = "";
    let detailsObj = data;
    if (typeof rawDetail === "string" && rawDetail.trim()) {
      rawMessage = rawDetail.trim();
    } else if (rawDetail && typeof rawDetail === "object") {
      rawMessage = String(rawDetail.message || rawDetail.detail || "").trim() || fallbackMessage;
      code = String(rawDetail.code || rawDetail.error_code || "").trim();
      action = String(rawDetail.action || "").trim();
      detailsObj = { ...data, ...rawDetail };
    }
    if (rawMessage === fallbackMessage && typeof data?.message === "string" && data.message.trim()) {
      rawMessage = data.message.trim();
    }
    if (!code) {
      code = String(data?.code || data?.error_code || "").trim();
    }
    if (!action) {
      action = String(data?.action || "").trim();
    }
    const requestId =
      String(data?.request_id || (rawDetail && typeof rawDetail === "object" ? rawDetail.request_id : "") || headerReqId || "").trim();
    return {
      code,
      errorCode: code,
      message: requestId ? `${rawMessage} (Request ID: ${requestId})` : rawMessage,
      rawMessage,
      action,
      requestId,
      data: detailsObj,
    };
  } catch {
    return {
      code: "",
      errorCode: "",
      message: headerReqId ? `${fallbackMessage} (Request ID: ${headerReqId})` : fallbackMessage,
      rawMessage: fallbackMessage,
      action: "",
      requestId: headerReqId,
      data: null,
    };
  }
}

export const DEFAULT_UPLOAD_CONFIG = {
  extensions: [
    ".txt",
    ".csv",
    ".tsv",
    ".vcf",
    ".vcf.gz",
    ".gz",
    ".xlsx",
    ".xls",
    ".ped",
    ".map",
    ".tped",
    ".tfam",
    ".json",
  ],
  unsupported_extensions: [".fastq", ".fq"],
  max_file_size_bytes: 50 * 1024 * 1024,
  max_file_size_mb: 50,
  accept: ".txt,.csv,.tsv,.vcf,.vcf.gz,.gz,.xlsx,.xls,.ped,.map,.tped,.tfam,.json",
};

export async function fetchUploadConfig(token) {
  try {
    const res = await apiFetch("/api/pgx/upload-config", { method: "GET" }, token);
    if (!res || !res.ok) {
      return DEFAULT_UPLOAD_CONFIG;
    }
    const data = await res.json();
    if (!data || !Array.isArray(data.extensions)) {
      return DEFAULT_UPLOAD_CONFIG;
    }
    return {
      ...DEFAULT_UPLOAD_CONFIG,
      ...data,
      accept: data.accept || data.extensions.join(","),
    };
  } catch {
    return DEFAULT_UPLOAD_CONFIG;
  }
}

export const fetchServerReportPdf = async (reportId, token) => {
  const res = await apiFetch(`/api/reports/${encodeURIComponent(reportId)}/pdf`, { method: "GET" }, token);
  if (!res.ok) {
    const err = await parseApiError(res, "Failed to render server PDF report.");
    throw new Error(err.message);
  }
  return res.blob();
};

export default BASE_URL;
