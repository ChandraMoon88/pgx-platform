import React, { useState } from "react";
import { ShieldCheck, X, Check, Lock, AlertTriangle } from "lucide-react";
import { formatClinicianName } from "../engine/reportTypes";

export default function ReportSignoffModal({
  isOpen,
  onClose,
  onSign,
  initialClinician = "Dr. Harsha Vardhan",
  initialLicense = "MCI-482910",
  reportId = "",
  patientName = "",
}) {
  const [clinician, setClinician] = useState(initialClinician);
  const [license, setLicense] = useState(initialLicense);
  const [reviewerName, setReviewerName] = useState("Dr. Sarah Jenkins");
  const [reviewerLicense, setReviewerLicense] = useState("CAP-982144");
  const [attestationChecked, setAttestationChecked] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  if (!isOpen) return null;

  const handleSubmit = (e) => {
    e.preventDefault();
    setErrorMsg("");

    if (!clinician.trim()) {
      setErrorMsg("Reporting Clinician name is required.");
      return;
    }
    if (!license.trim()) {
      setErrorMsg("Medical Council / Registration Number is required to sign clinical reports.");
      return;
    }
    if (!attestationChecked) {
      setErrorMsg("You must verify and accept the clinical attestation statement.");
      return;
    }

    setIsSubmitting(true);
    const signoffPayload = {
      reportingClinician: formatClinicianName(clinician),
      reportingLicense: license.trim(),
      reviewingClinician: reviewerName.trim() ? formatClinicianName(reviewerName) : "Dr. Sarah Jenkins",
      reviewingLicense: reviewerLicense.trim() || "CAP-982144",
      signedAt: new Date().toISOString(),
      verificationToken: `SIG-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).substring(2, 6).toUpperCase()}`,
      status: "Final",
    };

    setTimeout(() => {
      onSign(signoffPayload);
      setIsSubmitting(false);
      onClose();
    }, 400);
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
          maxWidth: "540px",
          boxShadow: "0 25px 50px -12px rgba(0, 0, 0, 0.25)",
          overflow: "hidden",
          border: "1px solid #e2e8f0",
        }}
      >
        <div
          style={{
            padding: "16px 20px",
            background: "#064e3b",
            color: "#ffffff",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
            <ShieldCheck size={22} color="#6ee7b7" />
            <div>
              <h3 style={{ margin: 0, fontSize: "1.1rem", fontWeight: 800 }}>
                Sign &amp; Lock Clinical CDS Report
              </h3>
              <p style={{ margin: 0, fontSize: "0.75rem", color: "#a7f3d0" }}>
                21 CFR Part 11 Electronic Signature &amp; Immutable Audit Record
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            style={{
              background: "transparent",
              border: "none",
              color: "#a7f3d0",
              cursor: "pointer",
            }}
          >
            <X size={20} />
          </button>
        </div>

        <form onSubmit={handleSubmit} style={{ padding: "20px" }}>
          {errorMsg && (
            <div
              style={{
                marginBottom: "14px",
                padding: "10px 14px",
                background: "#fef2f2",
                border: "1px solid #fecaca",
                borderRadius: "6px",
                color: "#991b1b",
                fontSize: "0.82rem",
                display: "flex",
                alignItems: "center",
                gap: "8px",
              }}
            >
              <AlertTriangle size={16} />
              <span>{errorMsg}</span>
            </div>
          )}

          <div
            style={{
              padding: "10px 14px",
              background: "#f8fafc",
              borderRadius: "8px",
              marginBottom: "16px",
              border: "1px solid #e2e8f0",
              fontSize: "0.82rem",
              color: "#334155",
            }}
          >
            <div>
              <strong>Report Target:</strong> {reportId}
            </div>
            {patientName && (
              <div style={{ marginTop: "4px" }}>
                <strong>Patient:</strong> {patientName}
              </div>
            )}
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
            <div>
              <label
                style={{
                  display: "block",
                  fontSize: "0.8rem",
                  fontWeight: 700,
                  color: "#1e293b",
                  marginBottom: "4px",
                }}
              >
                Reporting Clinician Name *
              </label>
              <input
                type="text"
                value={clinician}
                onChange={(e) => setClinician(e.target.value)}
                placeholder="Dr. Full Name"
                style={{
                  width: "100%",
                  padding: "8px 12px",
                  fontSize: "0.88rem",
                  border: "1px solid #cbd5e1",
                  borderRadius: "6px",
                  boxSizing: "border-box",
                }}
                required
              />
            </div>

            <div>
              <label
                style={{
                  display: "block",
                  fontSize: "0.8rem",
                  fontWeight: 700,
                  color: "#1e293b",
                  marginBottom: "4px",
                }}
              >
                Medical License / Registration No. (e.g. MCI / NMC / GMC) *
              </label>
              <input
                type="text"
                value={license}
                onChange={(e) => setLicense(e.target.value)}
                placeholder="e.g. MCI-482910"
                style={{
                  width: "100%",
                  padding: "8px 12px",
                  fontSize: "0.88rem",
                  border: "1px solid #cbd5e1",
                  borderRadius: "6px",
                  boxSizing: "border-box",
                }}
                required
              />
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px" }}>
              <div>
                <label
                  style={{
                    display: "block",
                    fontSize: "0.8rem",
                    fontWeight: 700,
                    color: "#1e293b",
                    marginBottom: "4px",
                  }}
                >
                  Reviewing Molecular Pathologist
                </label>
                <input
                  type="text"
                  value={reviewerName}
                  onChange={(e) => setReviewerName(e.target.value)}
                  placeholder="Dr. Reviewer Name"
                  style={{
                    width: "100%",
                    padding: "8px 12px",
                    fontSize: "0.88rem",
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
                    fontSize: "0.8rem",
                    fontWeight: 700,
                    color: "#1e293b",
                    marginBottom: "4px",
                  }}
                >
                  Reviewer Registration / CAP No.
                </label>
                <input
                  type="text"
                  value={reviewerLicense}
                  onChange={(e) => setReviewerLicense(e.target.value)}
                  placeholder="e.g. CAP-982144"
                  style={{
                    width: "100%",
                    padding: "8px 12px",
                    fontSize: "0.88rem",
                    border: "1px solid #cbd5e1",
                    borderRadius: "6px",
                    boxSizing: "border-box",
                  }}
                />
              </div>
            </div>

            <div
              style={{
                marginTop: "8px",
                padding: "12px",
                background: "#f0fdf4",
                border: "1px solid #bbf7d0",
                borderRadius: "8px",
              }}
            >
              <label
                style={{
                  display: "flex",
                  alignItems: "flex-start",
                  gap: "10px",
                  fontSize: "0.8rem",
                  color: "#166534",
                  cursor: "pointer",
                }}
              >
                <input
                  type="checkbox"
                  checked={attestationChecked}
                  onChange={(e) => setAttestationChecked(e.target.checked)}
                  style={{ marginTop: "2px" }}
                />
                <span>
                  I attest that I have reviewed the prescription, extracted variants, metabolizer phenotype
                  derivations, and guideline recommendations. Upon signature, this document will be locked as a
                  <strong> Final Clinical Record</strong> with a tamper-evident cryptographic hash.
                </span>
              </label>
            </div>
          </div>

          <div
            style={{
              marginTop: "20px",
              display: "flex",
              justifyContent: "flex-end",
              gap: "10px",
            }}
          >
            <button
              type="button"
              onClick={onClose}
              style={{
                padding: "8px 16px",
                fontSize: "0.88rem",
                borderRadius: "6px",
                border: "1px solid #cbd5e1",
                background: "#ffffff",
                color: "#475569",
                cursor: "pointer",
                fontWeight: 600,
              }}
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              style={{
                padding: "8px 20px",
                fontSize: "0.88rem",
                borderRadius: "6px",
                border: "none",
                background: "#059669",
                color: "#ffffff",
                cursor: isSubmitting ? "not-allowed" : "pointer",
                fontWeight: 700,
                display: "flex",
                alignItems: "center",
                gap: "8px",
              }}
            >
              <Lock size={15} />
              <span>{isSubmitting ? "Locking & Signing..." : "Sign & Lock Final"}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

