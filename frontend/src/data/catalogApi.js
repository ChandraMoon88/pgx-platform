import { apiFetch } from "../api";

const _metadataCache = new Map();
const _assetCache = new Map();

export async function fetchCatalogMetadata(keys = [], token = undefined) {
  const keyList = Array.isArray(keys) ? keys.filter(Boolean) : [];
  const missing = keyList.filter((k) => !_metadataCache.has(k));
  if (missing.length > 0 || keyList.length === 0) {
    const query = keyList.length > 0 ? `?keys=${encodeURIComponent(missing.join(","))}` : "";
    const res = await apiFetch(`/api/pgx/catalog-metadata${query}`, {}, token);
    if (!res.ok) {
      let detail = `HTTP ${res.status}`;
      try {
        const body = await res.json();
        detail = body?.detail || detail;
      } catch {
        // Keep HTTP status fallback
      }
      throw new Error(`Failed to load PGx catalog metadata from server: ${detail}`);
    }
    const data = await res.json();
    Object.entries(data || {}).forEach(([k, v]) => {
      _metadataCache.set(k, v);
    });
  }
  const out = {};
  const targets = keyList.length > 0 ? keyList : Array.from(_metadataCache.keys());
  targets.forEach((k) => {
    if (_metadataCache.has(k)) out[k] = _metadataCache.get(k);
  });
  return out;
}

export async function fetchReferenceAssetDataUrl(assetKey, token = undefined) {
  if (!assetKey) return null;
  if (_assetCache.has(assetKey)) return _assetCache.get(assetKey);
  const res = await apiFetch(`/api/pgx/reference-assets/${encodeURIComponent(assetKey)}`, {}, token);
  if (!res.ok) return null;
  const blob = await res.blob();
  const dataUrl = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(reader.result);
    reader.onerror = () => reject(new Error(`Failed to read asset ${assetKey}`));
    reader.readAsDataURL(blob);
  });
  _assetCache.set(assetKey, dataUrl);
  return dataUrl;
}

export function clearCatalogMetadataCache() {
  _metadataCache.clear();
  _assetCache.clear();
}
