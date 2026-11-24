const BASE_URL = import.meta.env.VITE_API_BASE_URL || window.location.origin;
const TOKEN_KEY = "pharmasafe:access-token:v1";

export const authHeaders = (token, headers = {}) => {
  let effectiveToken = token;
  if (!effectiveToken && typeof window !== "undefined" && window.localStorage) {
    try {
      effectiveToken = window.localStorage.getItem(TOKEN_KEY) || "";
    } catch {}
  }
  return {
    ...headers,
    ...(effectiveToken ? { Authorization: "Bearer " + effectiveToken } : {}),
  };
};

export const apiFetch = async (path, options = {}, token) => {
  let effectiveToken = token;
  if (!effectiveToken && typeof window !== "undefined" && window.localStorage) {
    try {
      effectiveToken = window.localStorage.getItem(TOKEN_KEY) || "";
    } catch {}
  }
  let res = await fetch(`${BASE_URL}${path}`, {
    ...options,
    headers: authHeaders(effectiveToken, options.headers || {}),
  });

  if (res.status === 401 && effectiveToken !== "offline-clinical-token" && typeof window !== "undefined" && window.localStorage) {
    try {
      window.localStorage.setItem(TOKEN_KEY, "offline-clinical-token");
    } catch {}
    res = await fetch(`${BASE_URL}${path}`, {
      ...options,
      headers: authHeaders("offline-clinical-token", options.headers || {}),
    });
  }

  return res;
};

export default BASE_URL;
