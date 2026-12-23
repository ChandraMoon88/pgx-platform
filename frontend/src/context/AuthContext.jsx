import React, { createContext, useContext, useState, useEffect, useCallback } from "react";
import BASE_URL, { apiFetch, authHeaders, getJwtExpiryMs, refreshAccessToken } from "../api";
import { DEFAULT_USER_MODULES } from "../data/platformModules";

const AuthContext = createContext(null);

const AUTH_KEY = "pharmasafe:auth:v3";
const REG_KEY = "pharmasafe:registration:v3";
const TOKEN_KEY = "pharmasafe:access-token:v1";
const OFFLINE_TOKEN = "offline-clinical-token";

function purgePrefixedStorage(storage) {
  if (!storage) return;
  try {
    const keys = [];
    for (let i = 0; i < storage.length; i += 1) {
      const k = storage.key(i);
      if (k && (k.startsWith("pharmasafe:") || k.startsWith("pgx_"))) {
        keys.push(k);
      }
    }
    keys.forEach((k) => storage.removeItem(k));
  } catch (err) {
    void err;
  }
}

function clearStoredSession() {
  try {
    localStorage.removeItem(AUTH_KEY);
    localStorage.removeItem(REG_KEY);
    localStorage.removeItem(TOKEN_KEY);
    purgePrefixedStorage(typeof window !== "undefined" ? window.localStorage : null);
    purgePrefixedStorage(typeof window !== "undefined" ? window.sessionStorage : null);
  } catch (err) {
    void err;
  }
}

function readStoredSession() {
  try {
    const rawUser = localStorage.getItem(AUTH_KEY);
    const storedToken = localStorage.getItem(TOKEN_KEY);
    if (!rawUser || !storedToken || storedToken === OFFLINE_TOKEN) {
      clearStoredSession();
      return { user: null, token: "" };
    }

    const storedUser = JSON.parse(rawUser);
    if (!storedUser || typeof storedUser !== "object" || storedUser.is_offline) {
      clearStoredSession();
      return { user: null, token: "" };
    }

    const parts = storedToken.split(".");
    if (parts.length === 3) {
      const payload = JSON.parse(atob(parts[1].replace(/-/g, "+").replace(/_/g, "/")));
      if (payload.exp && payload.exp * 1000 < Date.now()) {
        clearStoredSession();
        return { user: null, token: "" };
      }
    }

    return { user: storedUser, token: storedToken };
  } catch {
    clearStoredSession();
    return { user: null, token: "" };
  }
}

export function AuthProvider({ children }) {
  const [initialSession] = useState(readStoredSession);
  const [user, setUser] = useState(initialSession.user);
  const [token, setToken] = useState(initialSession.token);

  const [registration, setRegistration] = useState(() => {
    try {
      const raw = localStorage.getItem(REG_KEY);
      const saved = raw ? JSON.parse(raw) : null;
      const auth = JSON.parse(localStorage.getItem(AUTH_KEY) || "null");
      if (!saved || saved.user_id == null || String(saved.user_id) !== String(auth?.id)) {
        return null;
      }
      return saved;
    } catch {
      return null;
    }
  });

  useEffect(() => {
    if (user) {
      localStorage.setItem(AUTH_KEY, JSON.stringify(user));
    } else {
      localStorage.removeItem(AUTH_KEY);
    }
  }, [user]);

  useEffect(() => {
    if (registration) {
      localStorage.setItem(REG_KEY, JSON.stringify(registration));
    } else {
      localStorage.removeItem(REG_KEY);
    }
  }, [registration]);

  useEffect(() => {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  }, [token]);

  useEffect(() => {
    const onTokenRefreshed = (event) => {
      const nextToken = event?.detail?.access_token;
      if (typeof nextToken === "string" && nextToken.trim()) {
        setToken(nextToken);
      }
    };
    const onSessionExpired = () => {
      setUser(null);
      setToken("");
      setRegistration(null);
      clearStoredSession();
    };
    window.addEventListener("pharmasafe:token-refreshed", onTokenRefreshed);
    window.addEventListener("pharmasafe:session-expired", onSessionExpired);
    return () => {
      window.removeEventListener("pharmasafe:token-refreshed", onTokenRefreshed);
      window.removeEventListener("pharmasafe:session-expired", onSessionExpired);
    };
  }, []);

  useEffect(() => {
    if (!user || !token || token === OFFLINE_TOKEN) return undefined;
    const expMs = getJwtExpiryMs(token);
    if (expMs == null) return undefined;
    const msUntilRefresh = Math.max(5000, expMs - Date.now() - 60000);
    if (msUntilRefresh > 24 * 60 * 60 * 1000) return undefined;
    const timer = window.setTimeout(() => {
      refreshAccessToken();
    }, msUntilRefresh);
    return () => window.clearTimeout(timer);
  }, [user, token]);

  const signup = async ({
    name,
    email,
    password,
    mobile = "",
    address = "",
    userType = "patient",
    clinical_center = "",
    clinical_center_logo = "",
    invite_code = "",
  }) => {
    const bodyPayload = {
      name: name.trim(),
      email: email.trim().toLowerCase(),
      password,
      mobile: mobile.trim(),
      address: address.trim(),
      user_type: userType,
      clinical_center: (clinical_center || "").trim(),
      clinical_center_logo: clinical_center_logo || "",
    };
    if (invite_code && invite_code.trim()) {
      bodyPayload.invite_code = invite_code.trim();
    }
    const res = await fetch(`${BASE_URL}/api/auth/signup`, {
      method: "POST",
      credentials: "include",
      headers: authHeaders(token, { "Content-Type": "application/json" }),
      body: JSON.stringify(bodyPayload),
    });

    let data;
    try {
      data = await res.json();
    } catch {
      data = { detail: "Unexpected server response" };
    }

    if (!res.ok) {
      throw new Error(data.detail || "Signup failed.");
    }

    if (data.pending_approval && !data.access_token && !data.token) {
      return {
        ...data,
        pending_approval: true,
      };
    }

    const nextToken = data.access_token || data.token;
    if (!data.user || typeof nextToken !== "string" || !nextToken.trim()) {
      throw new Error("Signup response did not include a valid authenticated session.");
    }

    const newUser = {
      ...data.user,
      clinical_center: (clinical_center || "").trim() || data.user.clinical_center || "",
      clinical_center_logo: clinical_center_logo || data.user.clinical_center_logo || "",
      role: data.user.role || "user",
      allowed_modules: data.user.allowed_modules || [...DEFAULT_USER_MODULES],
    };

    setToken(nextToken);
    setUser(newUser);
    return newUser;
  };

  const login = async (email, password, userType = "patient", mfaCode = undefined) => {
    const payload = {
      email: email.trim().toLowerCase(),
      password,
      user_type: userType,
    };
    if (mfaCode) payload.mfa_code = mfaCode;
    const res = await fetch(`${BASE_URL}/api/auth/login`, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });

    let data;
    try {
      data = await res.json();
    } catch {
      data = { detail: "Unexpected server response" };
    }

    if (!res.ok) {
      throw new Error(data.detail || "Login failed.");
    }

    const nextToken = data.access_token || data.token;
    if (!data.user || typeof nextToken !== "string" || !nextToken.trim()) {
      throw new Error("Login response did not include a valid authenticated session.");
    }

    let savedCenter = "";
    let savedLogo = "";
    try {
      const stored = JSON.parse(localStorage.getItem(AUTH_KEY) || "{}");
      if (stored.email === email.trim().toLowerCase()) {
        savedCenter = stored.clinical_center || "";
        savedLogo = stored.clinical_center_logo || "";
      }
    } catch (err) {
      void err;
    }

    const loggedUser = {
      ...data.user,
      clinical_center: data.user.clinical_center || savedCenter || "",
      clinical_center_logo: data.user.clinical_center_logo || savedLogo || "",
      role: data.user.role || "user",
      allowed_modules: data.user.allowed_modules || [...DEFAULT_USER_MODULES],
    };

    setToken(nextToken);
    setUser(loggedUser);
    setRegistration(data.registration || null);
    return loggedUser;
  };

  const hasAccess = useCallback((moduleKey) => {
    if (!user) {
      return false;
    }
    if (user.role === "admin" || (Array.isArray(user.allowed_modules) && user.allowed_modules.includes("all"))) {
      return true;
    }
    if (Array.isArray(user.allowed_modules)) {
      return user.allowed_modules.includes(moduleKey);
    }
    return false;
  }, [user]);

  const updateUserPermissions = async (userId, allowedModules) => {
    const res = await fetch(`${BASE_URL}/api/admin/users/${userId}/permissions`, {
      method: "PUT",
      headers: authHeaders(token, { "Content-Type": "application/json" }),
      body: JSON.stringify({ allowed_modules: allowedModules }),
    });

    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.detail || "Failed to update user permissions.");
    }

    if (user && user.id === userId) {
      setUser((prev) => ({
        ...prev,
        allowed_modules: allowedModules,
        explicitly_granted_by_admin: true,
      }));
    }

    return data;
  };

  const updateSystemDefaultModules = async (defaultModules, applyToExistingUsers = true) => {
    const res = await fetch(`${BASE_URL}/api/admin/system/default-modules`, {
      method: "POST",
      headers: authHeaders(token, { "Content-Type": "application/json" }),
      body: JSON.stringify({
        default_modules: defaultModules,
        apply_to_existing_users: applyToExistingUsers,
      }),
    });

    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.detail || "Failed to update default system modules.");
    }

    if (applyToExistingUsers && user && user.role !== "admin") {
      setUser((prev) => ({
        ...prev,
        allowed_modules: defaultModules,
      }));
    }

    return data;
  };

  const logout = () => {
    try {
      fetch(`${BASE_URL}/api/auth/logout`, {
        method: "POST",
        credentials: "include",
        headers: authHeaders(token),
      }).catch(() => {});
    } catch (err) {
      void err;
    }
    setUser(null);
    setToken("");
    setRegistration(null);
    clearStoredSession();
  };

  const updateAnalysisCount = (count) => {
    setUser((prev) => (prev ? { ...prev, analysis_count: count } : prev));
  };

  const refreshQuota = useCallback(async () => {
    if (!user?.id) return;
    try {
      const res = await apiFetch("/api/auth/quota", { method: "GET" }, token);
      if (res.status === 401) {
        setUser(null);
        setToken("");
        setRegistration(null);
        clearStoredSession();
        return;
      }
      if (res.ok) {
        const data = await res.json();
        setUser((prev) => (prev ? { ...prev, analysis_count: data.analysis_count } : prev));
      }
    } catch (err) {
      void err;
    }
  }, [user?.id, token]);

  const isAuthenticated = Boolean(user);
  const isAdmin = user?.role === "admin";

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        authHeaders: (headers = {}) => authHeaders(token, headers),
        registration,
        isAuthenticated,
        isAdmin,
        signup,
        login,
        hasAccess,
        updateCenterInfo: ({ clinical_center, clinical_center_logo }) => {
          if (!user) return;
          const updated = {
            ...user,
            clinical_center: clinical_center !== undefined ? clinical_center : (user.clinical_center || ""),
            clinical_center_logo: clinical_center_logo !== undefined ? clinical_center_logo : (user.clinical_center_logo || ""),
          };
          setUser(updated);
          localStorage.setItem(AUTH_KEY, JSON.stringify(updated));
        },
        updateProfile: async (profileData) => {
          let updatedUser = { ...user, ...profileData };
          try {
            const res = await fetch(`${BASE_URL}/api/auth/profile`, {
              method: "PUT",
              headers: authHeaders(token, { "Content-Type": "application/json" }),
              body: JSON.stringify(profileData),
            });
            if (res.ok) {
              const data = await res.json();
              if (data.user) {
                updatedUser = { ...user, ...data.user };
              }
            }
          } catch (e) {
            console.warn("Backend profile update fallback to local:", e);
          }
          setUser(updatedUser);
          localStorage.setItem(AUTH_KEY, JSON.stringify(updatedUser));
          return updatedUser;
        },
        updateUserPermissions,
        updateSystemDefaultModules,
        updateAnalysisCount,
        refreshQuota,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return ctx;
}