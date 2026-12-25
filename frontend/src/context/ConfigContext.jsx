import React, { createContext, useContext, useState, useEffect, useCallback, useMemo } from "react";
import BASE_URL from "../api";
import { setLocale } from "../i18n";

const ConfigContext = createContext({
  activeRelease: null,
  kbReleases: [],
  badgeTaxonomy: [],
  badgeByCode: {},
  systemDisclaimers: [],
  disclaimersByKey: {},
  assayPanelLimitations: [],
  guidelineAuthorities: [],
  tenantPreferences: null,
  loading: true,
  error: null,
  reload: () => {},
});

export function ConfigProvider({ children, organizationId = "default", locale = "en" }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const loadConfig = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({ organization_id: organizationId, locale });
      const res = await fetch(`${BASE_URL}/api/config/bootstrap?${qs.toString()}`, {
        headers: { Accept: "application/json" },
      });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const json = await res.json();
      setData(json);
      const nextLocale = json?.tenant_preferences?.locale || locale;
      if (nextLocale) {
        setLocale(nextLocale);
      }
    } catch (err) {
      setError(err?.message || "config_load_failed");
    } finally {
      setLoading(false);
    }
  }, [organizationId, locale]);

  useEffect(() => {
    loadConfig();
  }, [loadConfig]);

  const value = useMemo(() => {
    const badges = Array.isArray(data?.report_badge_taxonomy) ? data.report_badge_taxonomy : [];
    const badgeByCode = {};
    for (const b of badges) {
      if (b?.badge_code) {
        badgeByCode[String(b.badge_code).toUpperCase()] = b;
      }
    }
    return {
      activeRelease: data?.active_release || null,
      kbReleases: Array.isArray(data?.kb_releases) ? data.kb_releases : [],
      badgeTaxonomy: badges,
      badgeByCode,
      systemDisclaimers: Array.isArray(data?.system_disclaimers) ? data.system_disclaimers : [],
      disclaimersByKey: data?.disclaimers_by_key || {},
      assayPanelLimitations: Array.isArray(data?.assay_panel_limitations) ? data.assay_panel_limitations : [],
      guidelineAuthorities: Array.isArray(data?.guideline_authorities) ? data.guideline_authorities : [],
      tenantPreferences: data?.tenant_preferences || null,
      loading,
      error,
      reload: loadConfig,
    };
  }, [data, loading, error, loadConfig]);

  return <ConfigContext.Provider value={value}>{children}</ConfigContext.Provider>;
}

export function useAppConfig() {
  return useContext(ConfigContext);
}
