import React, { useEffect, useState } from "react";
import { useParams, Link } from "react-router-dom";
import { ShieldCheck, CheckCircle2, AlertTriangle, Stethoscope, Lock, ArrowLeft, RefreshCw } from "lucide-react";

export default function ReportVerificationPage() {
  const { token } = useParams();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const verifyToken = async (verificationToken) => {
    setLoading(true);
    setError("");
    setData(null);
    const cleanToken = (verificationToken || "").trim();
    if (!cleanToken) {
      setError("No verification token was provided in the URL.");
      setLoading(false);
      return;
    }
    try {
      const res = await fetch(`/api/public/verify/${encodeURIComponent(cleanToken)}`);
      let json = null;
      try {
        json = await res.json();
      } catch {
        json = null;
      }
      if (!res.ok || !json || json.valid !== true) {
        throw new Error(json?.detail || "Invalid, unsigned, or unverified document authentication token.");
      }
      setData(json);
    } catch (err) {
      setData(null);
      setError(err?.message || "Verification failed: unable to validate token against registry.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    verifyToken(token);
  }, [token]);

  return (
    <div
      style={{
        minHeight: "100vh",
        background: "#f8fafc",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        padding: "1.5rem",
        fontFamily: "Inter, system-ui, sans-serif",
      }}
    >
      <div
        style={{
          width: "100%",
          maxWidth: "540px",
          background: "#ffffff",
          borderRadius: "16px",
          border: "1px solid #e2e8f0",
          boxShadow: "0 10px 25px -5px rgba(0, 0, 0, 0.05)",
          overflow: "hidden",
        }}
      >
        <div
          style={{
            background: "linear-gradient(135deg, #065f46 0%, #047857 100%)",
            color: "#ffffff",
            padding: "1.75rem 1.5rem",
            textAlign: "center",
          }}
        >
          <div
            style={{
              width: "56px",
              height: "56px",
              borderRadius: "50%",
              background: "rgba(255, 255, 255, 0.15)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              margin: "0 auto 1rem auto",
            }}
          >
            <ShieldCheck size={32} color="#ffffff" />
          </div>
          <h1 style={{ margin: "0 0 0.35rem 0", fontSize: "1.4rem", fontWeight: 800 }}>
            Clinical Document Verification
          </h1>
          <p style={{ margin: 0, fontSize: "0.85rem", opacity: 0.9 }}>
            Clinical PGx Cryptographic Registry
          </p>
        </div>

        <div style={{ padding: "1.75rem" }}>
          {loading ? (
            <div style={{ textAlign: "center", padding: "2rem" }}>
              <RefreshCw size={28} className="spin" color="#059669" />
              <p style={{ marginTop: "0.75rem", color: "#64748b", fontSize: "0.9rem" }}>
                Verifying digital token against cryptographic registry...
              </p>
            </div>
          ) : error ? (
            <div
              style={{
                background: "#fef2f2",
                border: "1px solid #fecaca",
                borderRadius: "10px",
                padding: "1rem",
                color: "#991b1b",
                display: "flex",
                alignItems: "center",
                gap: "10px",
              }}
            >
              <AlertTriangle size={20} />
              <div>
                <strong>Verification Failed:</strong> {error}
              </div>
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: "1.25rem" }}>
              <div
                style={{
                  background: "#f0fdf4",
                  border: "1.5px solid #86efac",
                  borderRadius: "10px",
                  padding: "0.85rem 1rem",
                  display: "flex",
                  alignItems: "center",
                  gap: "10px",
                }}
              >
                <CheckCircle2 size={24} color="#16a34a" />
                <div>
                  <div style={{ fontWeight: 800, color: "#166534", fontSize: "0.95rem" }}>
                    {data?.status || "Document Authenticity Verified"}
                  </div>
                  <div style={{ fontSize: "0.78rem", color: "#15803d" }}>
                    Cryptographic signature matches valid electronic medical record
                  </div>
                </div>
              </div>

              <div
                style={{
                  background: "#f8fafc",
                  borderRadius: "10px",
                  border: "1px solid #e2e8f0",
                  padding: "1rem",
                  fontSize: "0.85rem",
                  display: "flex",
                  flexDirection: "column",
                  gap: "0.6rem",
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", borderBottom: "1px solid #e2e8f0", paddingBottom: "0.4rem" }}>
                  <span style={{ color: "#64748b" }}>Report ID:</span>
                  <strong style={{ color: "#0f172a" }}>{data?.report_id || "—"}</strong>
                </div>

                <div style={{ display: "flex", justifyContent: "space-between", borderBottom: "1px solid #e2e8f0", paddingBottom: "0.4rem" }}>
                  <span style={{ color: "#64748b" }}>Hash Valid:</span>
                  <strong style={{ color: data?.valid ? "#15803d" : "#991b1b" }}>{data?.valid ? "Yes" : "No"}</strong>
                </div>

                <div style={{ display: "flex", justifyContent: "space-between", borderBottom: "1px solid #e2e8f0", paddingBottom: "0.4rem" }}>
                  <span style={{ color: "#64748b" }}>Signer Role / Registration:</span>
                  <strong style={{ color: "#0f172a", textAlign: "right" }}>
                    {[data?.signer_role || "Reviewing Clinician", data?.registration_number].filter(Boolean).join(" · ")}
                  </strong>
                </div>

                <div style={{ display: "flex", justifyContent: "space-between", borderBottom: "1px solid #e2e8f0", paddingBottom: "0.4rem" }}>
                  <span style={{ color: "#64748b" }}>Signed Date:</span>
                  <strong style={{ color: "#0f172a", textAlign: "right" }}>{data?.signed_at || data?.timestamp || "—"}</strong>
                </div>

                <div style={{ display: "flex", justifyContent: "space-between", borderBottom: "1px solid #e2e8f0", paddingBottom: "0.4rem" }}>
                  <span style={{ color: "#64748b" }}>Issuing Network:</span>
                  <strong style={{ color: "#0f172a", textAlign: "right" }}>{data?.issuing_organization}</strong>
                </div>

                <div style={{ display: "flex", justifyContent: "space-between", borderBottom: "1px solid #e2e8f0", paddingBottom: "0.4rem" }}>
                  <span style={{ color: "#64748b" }}>Accreditation:</span>
                  <strong style={{ color: "#0f172a" }}>{data?.accreditation}</strong>
                </div>

                <div style={{ display: "flex", justifyContent: "space-between", borderBottom: "1px solid #e2e8f0", paddingBottom: "0.4rem" }}>
                  <span style={{ color: "#64748b" }}>Verification Token:</span>
                  <code style={{ background: "#e2e8f0", padding: "0.15rem 0.4rem", borderRadius: "4px", fontSize: "0.8rem" }}>
                    {data?.verification_hash || token}
                  </code>
                </div>

                <div style={{ display: "flex", justifyContent: "space-between", borderBottom: "1px solid #e2e8f0", paddingBottom: "0.4rem" }}>
                  <span style={{ color: "#64748b" }}>Engine Protocol:</span>
                  <strong style={{ color: "#0f172a" }}>{data?.engine_version}</strong>
                </div>

                <div style={{ display: "flex", justifyContent: "space-between" }}>
                  <span style={{ color: "#64748b" }}>Clinical Knowledge:</span>
                  <strong style={{ color: "#059669" }}>{data?.knowledge_release}</strong>
                </div>
              </div>

              <div
                style={{
                  display: "flex",
                  alignItems: "flex-start",
                  gap: "8px",
                  fontSize: "0.78rem",
                  color: "#64748b",
                  lineHeight: 1.5,
                  padding: "0.5rem 0.25rem",
                }}
              >
                <Lock size={15} color="#94a3b8" style={{ marginTop: "2px", flexShrink: 0 }} />
                <span>
                  <strong>Zero-PII Privacy Protection:</strong> Under HIPAA, GDPR, and clinical data governance rules,
                  patient personal identities, genetic genotypes, and specific prescriptions are not transmitted across
                  public verification endpoints.
                </span>
              </div>
            </div>
          )}

          <div style={{ marginTop: "1.5rem", textAlign: "center" }}>
            <Link
              to="/login"
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "6px",
                fontSize: "0.85rem",
                fontWeight: 600,
                color: "#059669",
                textDecoration: "none",
              }}
            >
              <ArrowLeft size={14} />
              <span>Sign in to Clinician Portal</span>
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}

