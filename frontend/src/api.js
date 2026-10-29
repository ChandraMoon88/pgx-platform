const BASE_URL = import.meta.env.VITE_API_BASE_URL || window.location.origin;

export const authHeaders = (token, headers = {}) => ({
  ...headers,
  ...(token ? { Authorization: "Bearer " + token } : {}),
});

export const apiFetch = (path, options = {}, token) =>
  fetch(`${BASE_URL}${path}`, {
    ...options,
    headers: authHeaders(token, options.headers || {}),
  });

export default BASE_URL;
