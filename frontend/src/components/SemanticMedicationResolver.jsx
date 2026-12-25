import React, { useMemo, useState } from "react";
import { apiFetch } from "../api";

export default function SemanticMedicationResolver({
  token,
  kind = "medication_list",
  source = "typed",
  actionLabel = "Run analysis",
  onConfirmed,
}) {
  const [rawInput, setRawInput] = useState("");
  const [resolving, setResolving] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [resolutionMeta, setResolutionMeta] = useState(null);
  const [items, setItems] = useState([]);
  const [removedCount, setRemovedCount] = useState(0);

  const handleResolve = async () => {
    const trimmed = rawInput.trim();
    if (!trimmed) {
      setErrorMsg("Enter a medication list or clinical text to resolve.");
      return;
    }
    setResolving(true);
    setErrorMsg("");
    try {
      const res = await apiFetch(
        "/api/semantic/resolve",
        {
          method: "POST",
          body: JSON.stringify({ kind, text: trimmed, source }),
        },
        token
      );
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data?.detail || "Unable to resolve input terms.");
        return;
      }
      setResolutionMeta({
        request_id: data.request_id,
        prompt_version: data.prompt_version,
        model_id: data.model_id,
        knowledge_release_id: data.knowledge_release_id,
        provider: data.provider,
      });
      setItems(
        (data.items || []).map((it, idx) => ({
          ...it,
          _rowId: `${idx}-${it.raw_text}`,
          confirmed: false,
          edited: false,
          customName: it.matched?.name || "",
        }))
      );
      setRemovedCount(0);
    } catch {
      setErrorMsg("Network or server error while resolving terms.");
    } finally {
      setResolving(false);
    }
  };

  const handleConfirmToggle = (rowId) => {
    setItems((prev) =>
      prev.map((it) => {
        if (it._rowId !== rowId || !it.matched?.id) return it;
        return { ...it, confirmed: !it.confirmed };
      })
    );
  };

  const handlePickAlternative = (rowId, alt) => {
    setItems((prev) =>
      prev.map((it) => {
        if (it._rowId !== rowId) return it;
        return {
          ...it,
          status: "matched",
          matched: { id: alt.id, name: alt.name },
          customName: alt.name,
          edited: true,
          confirmed: true,
        };
      })
    );
  };

  const handleRemoveItem = (rowId) => {
    setItems((prev) => prev.filter((it) => it._rowId !== rowId));
    setRemovedCount((c) => c + 1);
  };

  const unresolvedItems = useMemo(
    () => items.filter((it) => it.status === "unresolved" || it.status === "ambiguous" || !it.matched?.id),
    [items]
  );
  const confirmedItems = useMemo(
    () => items.filter((it) => it.status === "matched" && Boolean(it.matched?.id) && it.confirmed),
    [items]
  );
  const hasUnconfirmed = useMemo(
    () => items.some((it) => (it.status === "matched" && !it.confirmed) || it.status === "ambiguous" || (it.status === "unresolved" && !it.confirmed)),
    [items]
  );

  const canRunAnalysis = items.length > 0 && confirmedItems.length > 0 && !hasUnconfirmed && !submitting;

  const handleRunAnalysis = async () => {
    if (!canRunAnalysis) return;
    setSubmitting(true);
    setErrorMsg("");
    try {
      if (resolutionMeta?.request_id) {
        const editedCount = confirmedItems.filter((it) => it.edited).length;
        await apiFetch(
          "/api/semantic/confirm",
          {
            method: "POST",
            body: JSON.stringify({
              request_id: resolutionMeta.request_id,
              accepted_count: confirmedItems.length - editedCount,
              edited_count: editedCount,
              rejected_count: removedCount,
              confirmed_ids: confirmedItems.map((it) => it.matched.id),
            }),
          },
          token
        );
      }
      onConfirmed?.({
        confirmedItems: confirmedItems.map((it) => ({
          id: it.matched.id,
          name: it.matched.name,
          raw_text: it.raw_text,
          is_combination: Boolean(it.is_combination),
          components: Array.isArray(it.components) ? it.components : [],
        })),
        unscreenedItems: unresolvedItems.map((it) => ({
          raw_text: it.raw_text,
          status: "not screened",
        })),
        meta: resolutionMeta,
      });
      setItems([]);
      setRawInput("");
    } catch {
      setErrorMsg("Unable to record confirmation.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      data-testid="semantic-resolver-panel"
      style={{
        padding: "16px",
        borderRadius: "10px",
        border: "1px solid var(--border-subtle)",
        backgroundColor: "var(--surface-elevated)",
        marginBottom: "16px",
      }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "8px", gap: "8px", flexWrap: "wrap" }}>
        <strong>Semantic Medication Normalization &amp; Clinician Review</strong>
        {resolutionMeta && (
          <span style={{ fontSize: "0.75rem", color: "var(--text-secondary)" }}>
            {resolutionMeta.provider} · {resolutionMeta.model_id} · {resolutionMeta.prompt_version}
          </span>
        )}
      </div>

      <div style={{ display: "flex", gap: "8px", alignItems: "flex-start", flexWrap: "wrap" }}>
        <textarea
          aria-label="Free-text or OCR medication list"
          rows={2}
          placeholder="Paste messy or brand medications (e.g. pt on clopi 75 + omep 20, Plavix)..."
          value={rawInput}
          onChange={(e) => setRawInput(e.target.value)}
          style={{
            flex: "1 1 280px",
            padding: "8px 10px",
            borderRadius: "8px",
            border: "1px solid var(--border-subtle)",
            fontFamily: "inherit",
            fontSize: "0.9rem",
          }}
        />
        <button
          type="button"
          data-testid="semantic-resolve-btn"
          disabled={resolving || !rawInput.trim()}
          onClick={handleResolve}
          style={{
            padding: "9px 14px",
            borderRadius: "8px",
            border: "none",
            backgroundColor: "#0f766e",
            color: "#ffffff",
            fontWeight: 700,
            cursor: resolving ? "wait" : "pointer",
          }}
        >
          {resolving ? "Resolving..." : "Resolve Terms"}
        </button>
      </div>

      {errorMsg && (
        <div role="alert" style={{ marginTop: "8px", color: "#b91c1c", fontSize: "0.85rem", fontWeight: 600 }}>
          {errorMsg}
        </div>
      )}

      {items.length > 0 && (
        <div data-testid="semantic-review-list" style={{ marginTop: "12px", display: "flex", flexDirection: "column", gap: "8px" }}>
          {items.map((item) => {
            const isAmbig = item.status === "ambiguous";
            const isUnres = item.status === "unresolved";
            return (
              <div
                key={item._rowId}
                data-testid={`semantic-item-${item._rowId}`}
                style={{
                  padding: "10px 12px",
                  borderRadius: "8px",
                  border: `1px solid ${isUnres || isAmbig ? "#f59e0b" : item.confirmed ? "#16a34a" : "#cbd5e1"}`,
                  backgroundColor: isUnres || isAmbig ? "#fffbeb" : item.confirmed ? "#f0fdf4" : "#ffffff",
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                  <div>
                    <span style={{ fontWeight: 700 }}>{item.raw_text}</span>
                    {item.matched ? (
                      <span style={{ marginLeft: "8px", color: "#0f766e", fontWeight: 700 }}>
                        → {item.matched.name} ({item.matched.id}, conf {Math.round((item.confidence || 0) * 100)}%)
                      </span>
                    ) : (
                      <span data-testid="semantic-not-screened-badge" style={{ marginLeft: "8px", color: "#92400e", fontWeight: 700 }}>
                        {isAmbig ? "Ambiguous — selection required (not screened)" : "Unresolved — not screened"}
                      </span>
                    )}
                    <span style={{ marginLeft: "8px", fontSize: "0.75rem", color: "var(--text-tertiary)" }}>[{item.source}]</span>
                  </div>

                  <div style={{ display: "flex", gap: "6px", alignItems: "center" }}>
                    {item.status === "matched" && item.matched?.id && (
                      <button
                        type="button"
                        onClick={() => handleConfirmToggle(item._rowId)}
                        style={{
                          padding: "5px 10px",
                          borderRadius: "6px",
                          border: "1px solid #16a34a",
                          backgroundColor: item.confirmed ? "#16a34a" : "#ffffff",
                          color: item.confirmed ? "#ffffff" : "#15803d",
                          fontWeight: 700,
                          cursor: "pointer",
                        }}
                      >
                        {item.confirmed ? "Confirmed" : "Confirm"}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleRemoveItem(item._rowId)}
                      style={{
                        padding: "5px 10px",
                        borderRadius: "6px",
                        border: "1px solid #fca5a5",
                        backgroundColor: "var(--surface-card)",
                        color: "#b91c1c",
                        cursor: "pointer",
                      }}
                    >
                      Remove
                    </button>
                  </div>
                </div>

                {item.is_combination && Array.isArray(item.components) && item.components.length > 0 && (
                  <div style={{ marginTop: "4px", fontSize: "0.8rem", color: "var(--text-secondary)" }}>
                    Combination components: {item.components.map((c) => `${c.name} (${c.id})`).join(", ")}
                  </div>
                )}

                {Array.isArray(item.alternatives) && item.alternatives.length > 0 && (isAmbig || isUnres) && (
                  <div style={{ marginTop: "6px", display: "flex", gap: "6px", flexWrap: "wrap", alignItems: "center" }}>
                    <span style={{ fontSize: "0.78rem", color: "#78350f", fontWeight: 600 }}>Select candidate:</span>
                    {item.alternatives.map((alt) => (
                      <button
                        key={alt.id}
                        type="button"
                        onClick={() => handlePickAlternative(item._rowId, alt)}
                        style={{
                          padding: "3px 8px",
                          borderRadius: "999px",
                          border: "1px solid #d97706",
                          backgroundColor: "var(--surface-card)",
                          color: "#92400e",
                          fontSize: "0.78rem",
                          fontWeight: 600,
                          cursor: "pointer",
                        }}
                      >
                        {alt.name}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            );
          })}

          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: "6px", flexWrap: "wrap", gap: "8px" }}>
            <span style={{ fontSize: "0.8rem", color: "var(--text-secondary)" }}>
              {hasUnconfirmed
                ? "Confirm every resolved medication or remove unresolved/ambiguous rows before running analysis."
                : `${confirmedItems.length} confirmed medication(s) ready.`}
            </span>
            <button
              type="button"
              data-testid="semantic-run-analysis-btn"
              disabled={!canRunAnalysis}
              onClick={handleRunAnalysis}
              style={{
                padding: "8px 16px",
                borderRadius: "8px",
                border: "none",
                backgroundColor: canRunAnalysis ? "#0f766e" : "#94a3b8",
                color: "#ffffff",
                fontWeight: 700,
                cursor: canRunAnalysis ? "pointer" : "not-allowed",
              }}
            >
              {actionLabel}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
