import React, { useState, useEffect } from "react";
import { Share2, X, Copy, Check, Clock, Trash2, ExternalLink } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { createShareLink, getReportShares, revokeShareLink } from "../engine/SharedReportStorage";

export default function ShareReportModal({ isOpen, onClose, report }) {
  const [hours, setHours] = useState(48);
  const [recipient, setRecipient] = useState("External Consulting Physician");
  const [currentLink, setCurrentLink] = useState(null);
  const [copied, setCopied] = useState(false);
  const [activeShares, setActiveShares] = useState([]);

  useEffect(() => {
    if (report?.id) {
      setActiveShares(getReportShares(report.id));
    }
  }, [report, isOpen]);

  if (!isOpen || !report) return null;

  const handleGenerateLink = () => {
    const share = createShareLink({
      reportId: report.id,
      recipient,
      expiresInHours: hours,
      metadata: {
        patientName: report.patient?.name || "Anonymous",
        version: report.version || "v1.0",
      },
    });
    setCurrentLink(share);
    setActiveShares(getReportShares(report.id));
  };

  const handleCopy = (url) => {
    navigator.clipboard.writeText(url);
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  };

  const handleRevoke = (shareId) => {
    revokeShareLink(shareId);
    setActiveShares(getReportShares(report.id));
    if (currentLink?.id === shareId) {
      setCurrentLink(null);
    }
  };

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        backgroundColor: "rgba(15, 23, 42, 0.65)",
        backdropFilter: "blur(4px)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        zIndex: 99999,
        padding: "1rem",
      }}
    >
      <div
        style={{
          background: "#ffffff",
          borderRadius: "12px",
          width: "100%",
          maxWidth: "600px",
          boxShadow: "0 25px 50px -12px rgba(0, 0, 0, 0.25)",
          overflow: "hidden",
          border: "1px solid #e2e8f0",
          maxHeight: "90vh",
          display: "flex",
          flexDirection: "column",
        }}
      >
        <div
          style={{
            padding: "16px 20px",
            background: "#1e293b",
            color: "#ffffff",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
            <Share2 size={20} color="#38bdf8" />
            <div>
              <h3 style={{ margin: 0, fontSize: "1.05rem", fontWeight: 700 }}>
                Secure Expiring Clinical Share Link (Rule C4)
              </h3>
              <p style={{ margin: 0, fontSize: "0.75rem", color: "#94a3b8" }}>
                Generate time-restricted, revocable access token with audit traceability
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            style={{
              background: "transparent",
              border: "none",
              color: "#94a3b8",
              cursor: "pointer",
            }}
          >
            <X size={20} />
          </button>
        </div>

        <div style={{ padding: "20px", overflowY: "auto", flex: 1 }}>
          <div
            style={{
              background: "#f8fafc",
              padding: "12px 14px",
              borderRadius: "8px",
              marginBottom: "16px",
              border: "1px solid #e2e8f0",
              fontSize: "0.82rem",
            }}
          >
            <div>
              <strong>Target Report:</strong> {report.title} ({report.id})
            </div>
            <div>
              <strong>Patient:</strong> {report.patient?.name} (MRN: {report.patient?.mrn})
            </div>
          </div>

          {/* Generator Controls */}
          <div style={{ display: "grid", gridTemplateColumns: "1.2fr 1fr", gap: "12px", marginBottom: "14px" }}>
            <div>
              <label
                style={{
                  display: "block",
                  fontSize: "0.78rem",
                  fontWeight: 700,
                  color: "#334155",
                  marginBottom: "4px",
                }}
              >
                Intended Recipient / Department
              </label>
              <input
                type="text"
                value={recipient}
                onChange={(e) => setRecipient(e.target.value)}
                placeholder="e.g. Cardiology Outpatient Clinic"
                style={{
                  width: "100%",
                  padding: "7px 10px",
                  fontSize: "0.82rem",
                  border: "1px solid #cbd5e1",
                  borderRadius: "6px",
                  boxSizing: "border-box",
                }}
              />
            </div>

            <div>
              <label
                style={{
                  display: "block",
                  fontSize: "0.78rem",
                  fontWeight: 700,
                  color: "#334155",
                  marginBottom: "4px",
                }}
              >
                Expiration Window
              </label>
              <select
                value={hours}
                onChange={(e) => setHours(Number(e.target.value))}
                style={{
                  width: "100%",
                  padding: "7px 10px",
                  fontSize: "0.82rem",
                  border: "1px solid #cbd5e1",
                  borderRadius: "6px",
                  boxSizing: "border-box",
                }}
              >
                <option value={12}>12 Hours</option>
                <option value={24}>24 Hours</option>
                <option value={48}>48 Hours (Standard)</option>
                <option value={72}>72 Hours</option>
                <option value={168}>7 Days</option>
              </select>
            </div>
          </div>

          <button
            type="button"
            onClick={handleGenerateLink}
            style={{
              width: "100%",
              padding: "9px 16px",
              background: "#2563eb",
              color: "#ffffff",
              border: "none",
              borderRadius: "6px",
              fontSize: "0.85rem",
              fontWeight: 700,
              cursor: "pointer",
              marginBottom: "18px",
            }}
          >
            + Generate Secure Expiring Link
          </button>

          {/* Generated Share Display */}
          {currentLink && (
            <div
              style={{
                padding: "16px",
                background: "#f0fdf4",
                border: "1px solid #86efac",
                borderRadius: "8px",
                marginBottom: "20px",
              }}
            >
              <div style={{ display: "flex", gap: "16px", alignItems: "center" }}>
                <div style={{ background: "#ffffff", padding: "6px", borderRadius: "6px", border: "1px solid #cbd5e1" }}>
                  <QRCodeSVG value={currentLink.shareUrl} size={90} />
                </div>
                <div style={{ flex: 1 }}>
                  <div style={{ fontSize: "0.78rem", color: "#166534", fontWeight: 700, marginBottom: "4px" }}>
                    Share Link Created Successfully
                  </div>
                  <div style={{ fontSize: "0.75rem", color: "#475569", marginBottom: "8px" }}>
                    Expires: {currentLink.expiresAt}
                  </div>
                  <div style={{ display: "flex", gap: "8px" }}>
                    <input
                      type="text"
                      readOnly
                      value={currentLink.shareUrl}
                      style={{
                        flex: 1,
                        padding: "6px 8px",
                        fontSize: "0.75rem",
                        border: "1px solid #cbd5e1",
                        borderRadius: "4px",
                        background: "#ffffff",
                      }}
                    />
                    <button
                      type="button"
                      onClick={() => handleCopy(currentLink.shareUrl)}
                      style={{
                        padding: "6px 12px",
                        fontSize: "0.78rem",
                        background: copied ? "#166534" : "#059669",
                        color: "#ffffff",
                        border: "none",
                        borderRadius: "4px",
                        cursor: "pointer",
                        fontWeight: 600,
                        display: "flex",
                        alignItems: "center",
                        gap: "4px",
                      }}
                    >
                      {copied ? <Check size={14} /> : <Copy size={14} />}
                      <span>{copied ? "Copied!" : "Copy"}</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Active Shares List */}
          <div>
            <h4
              style={{
                fontSize: "0.82rem",
                textTransform: "uppercase",
                letterSpacing: "0.05em",
                color: "#64748b",
                margin: "0 0 8px 0",
              }}
            >
              Active Share Links for this Report ({activeShares.length})
            </h4>

            {activeShares.length === 0 ? (
              <div style={{ fontSize: "0.8rem", color: "#94a3b8", fontStyle: "italic", padding: "10px 0" }}>
                No active share links. Create one above to share securely.
              </div>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                {activeShares.map((s) => (
                  <div
                    key={s.id}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      padding: "8px 12px",
                      border: "1px solid #e2e8f0",
                      borderRadius: "6px",
                      background: "#f8fafc",
                      fontSize: "0.78rem",
                    }}
                  >
                    <div>
                      <div style={{ fontWeight: 700, color: "#1e293b" }}>{s.recipient}</div>
                      <div style={{ color: "#64748b", fontSize: "0.72rem" }}>
                        Expires: {s.expiresAt} &bull; Created by {s.createdBy}
                      </div>
                    </div>
                    <div style={{ display: "flex", gap: "6px" }}>
                      <button
                        type="button"
                        onClick={() => handleCopy(s.shareUrl)}
                        style={{
                          background: "#ffffff",
                          border: "1px solid #cbd5e1",
                          padding: "4px 8px",
                          borderRadius: "4px",
                          cursor: "pointer",
                        }}
                        title="Copy share URL"
                      >
                        <Copy size={12} />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRevoke(s.id)}
                        style={{
                          background: "#fee2e2",
                          border: "1px solid #fecaca",
                          color: "#991b1b",
                          padding: "4px 8px",
                          borderRadius: "4px",
                          cursor: "pointer",
                          fontWeight: 600,
                          display: "flex",
                          alignItems: "center",
                          gap: "4px",
                        }}
                        title="Revoke access immediately"
                      >
                        <Trash2 size={12} /> Revoke
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <div
          style={{
            padding: "12px 20px",
            background: "#f8fafc",
            borderTop: "1px solid #e2e8f0",
            display: "flex",
            justifyContent: "flex-end",
          }}
        >
          <button
            type="button"
            onClick={onClose}
            style={{
              padding: "7px 16px",
              fontSize: "0.85rem",
              borderRadius: "6px",
              border: "1px solid #cbd5e1",
              background: "#ffffff",
              color: "#334155",
              cursor: "pointer",
              fontWeight: 600,
            }}
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}

