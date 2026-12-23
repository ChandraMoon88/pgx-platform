import React, { useEffect, useState } from "react";
import { User, Edit2 } from "lucide-react";
import { REPORT_DISCLAIMER } from "./reportContent";
import { fetchReferenceAssetDataUrl } from "../../data/catalogApi";

export default function UnifiedFrontMatter({
  centerName,
  centerLogo,
  hasCustomCenter,
  clinicianName,
  patientName,
  subtitle = "Pharmacogenomic Clinical Decision Support Evaluation",
  onOpenBrandingModal,
}) {
  const [refPage1Url, setRefPage1Url] = useState(null);
  const [refPage2Url, setRefPage2Url] = useState(null);

  useEffect(() => {
    let active = true;
    fetchReferenceAssetDataUrl("report-reference-page-1.jpg")
      .then((u) => { if (active) setRefPage1Url(u); })
      .catch(() => {});
    fetchReferenceAssetDataUrl("report-reference-page-2.jpg")
      .then((u) => { if (active) setRefPage2Url(u); })
      .catch(() => {});
    return () => { active = false; };
  }, []);

  return (
    <div className="pgx-unified-front-matter" style={{ marginBottom: "2rem" }}>
      <section className="pgx-unified-cover-pages" aria-label="Reference Cover Pages">
        <div
          className="pgx-reference-page-container"
          style={{
            background: "#FFFFFF",
            border: "1.5px solid #CBD5E1",
            borderRadius: "10px",
            overflow: "hidden",
            boxShadow: "0 4px 14px rgba(0,0,0,0.04)",
            marginBottom: "1.75rem",
          }}
        >
          <div
            style={{
              background: "linear-gradient(135deg, #F8FAFC 0%, #F1F5F9 100%)",
              padding: "0.85rem 1.25rem",
              borderBottom: "1.5px solid #CBD5E1",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              flexWrap: "wrap",
              gap: "0.5rem",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
              <span
                style={{
                  fontSize: "0.76rem",
                  fontWeight: 800,
                  background: "#5638B7",
                  color: "#FFFFFF",
                  padding: "3px 8px",
                  borderRadius: "4px",
                  letterSpacing: "0.04em",
                }}
              >
                PAGE 1 OF REPORT
              </span>
              <strong style={{ fontSize: "0.95rem", color: "#0F172A" }}>
                Pharmacogenomics Fundamentals &amp; Precision Prescribing Overview
              </strong>
            </div>
            <span style={{ fontSize: "0.78rem", fontWeight: 700, color: "#64748B" }}>
              Foundational Basic Information
            </span>
          </div>
          <div style={{ padding: "1.25rem", textAlign: "center", background: "#F8FAFC" }}>
            {refPage1Url ? (
              <img
                src={refPage1Url}
                alt="Report Cover Page 1"
                style={{
                  width: "100%",
                  maxWidth: "850px",
                  height: "auto",
                  borderRadius: "6px",
                  border: "1px solid #CBD5E1",
                  boxShadow: "0 2px 10px rgba(0,0,0,0.06)",
                  display: "inline-block",
                }}
              />
            ) : (
              <div style={{ padding: "2rem", color: "#475569", fontSize: "0.9rem" }}>
                Pharmacogenomics Fundamentals &amp; Precision Prescribing Overview
              </div>
            )}
          </div>
        </div>

        <div className="pgx-page-break" style={{ pageBreakBefore: "always", breakBefore: "page" }} />

        <div
          className="pgx-reference-page-container"
          style={{
            background: "#FFFFFF",
            border: "1.5px solid #CBD5E1",
            borderRadius: "10px",
            overflow: "hidden",
            boxShadow: "0 4px 14px rgba(0,0,0,0.04)",
            marginBottom: "1.75rem",
          }}
        >
          <div
            style={{
              background: "linear-gradient(135deg, #F8FAFC 0%, #F1F5F9 100%)",
              padding: "0.85rem 1.25rem",
              borderBottom: "1.5px solid #CBD5E1",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              flexWrap: "wrap",
              gap: "0.5rem",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
              <span
                style={{
                  fontSize: "0.76rem",
                  fontWeight: 800,
                  background: "#5638B7",
                  color: "#FFFFFF",
                  padding: "3px 8px",
                  borderRadius: "4px",
                  letterSpacing: "0.04em",
                }}
              >
                PAGE 2 OF REPORT
              </span>
              <strong style={{ fontSize: "0.95rem", color: "#0F172A" }}>
                Patient Guide &amp; Clinical Guidance Principles
              </strong>
            </div>
            <span style={{ fontSize: "0.78rem", fontWeight: 700, color: "#64748B" }}>
              Clinical Interpretation Guide
            </span>
          </div>
          <div style={{ padding: "1.25rem", textAlign: "center", background: "#F8FAFC" }}>
            {refPage2Url ? (
              <img
                src={refPage2Url}
                alt="Report Cover Page 2"
                style={{
                  width: "100%",
                  maxWidth: "850px",
                  height: "auto",
                  borderRadius: "6px",
                  border: "1px solid #CBD5E1",
                  boxShadow: "0 2px 10px rgba(0,0,0,0.06)",
                  display: "inline-block",
                }}
              />
            ) : (
              <div style={{ padding: "2rem", color: "#475569", fontSize: "0.9rem" }}>
                Patient Guide &amp; Clinical Guidance Principles
              </div>
            )}
          </div>
        </div>
      </section>

      <div className="pgx-page-break" style={{ pageBreakBefore: "always", breakBefore: "page" }} />

      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: "1rem",
          padding: "1.15rem 1.5rem",
          marginBottom: "1.5rem",
          background: hasCustomCenter
            ? "linear-gradient(135deg, #F8FAFC 0%, #F1F5F9 100%)"
            : "linear-gradient(135deg, #F0FDF4 0%, #DCFCE7 100%)",
          borderRadius: "10px",
          border: hasCustomCenter ? "1.5px solid #CBD5E1" : "1.5px solid #86EFAC",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "1.1rem", minWidth: "240px", flex: 1 }}>
          <div
            style={{
              width: "54px",
              height: "54px",
              borderRadius: "8px",
              background: "#FFFFFF",
              border: "1.5px solid #E2E8F0",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              padding: "4px",
              flexShrink: 0,
            }}
          >
            <img
              src={centerLogo || "/tectum-logo.png"}
              alt={centerName}
              style={{ width: "100%", height: "100%", objectFit: "contain" }}
            />
          </div>
          <div style={{ minWidth: 0 }}>
            <div
              style={{
                fontSize: "1.25rem",
                fontWeight: 900,
                color: hasCustomCenter ? "#064E3B" : "#14532D",
                textTransform: "uppercase",
                wordBreak: "break-word",
              }}
            >
              {centerName}
            </div>
            <div style={{ fontSize: "0.86rem", fontWeight: 700, color: "#334155", marginTop: "2px" }}>
              {hasCustomCenter
                ? "Clinical Pharmacogenomics & Precision Prescribing Support"
                : "Precision Medicine Decision Support"}
            </div>
            <div style={{ fontSize: "0.8rem", color: "#64748B", marginTop: "2px" }}>
              Reporting Clinician: <strong style={{ color: "#0F172A" }}>{clinicianName}</strong>
            </div>
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: "0.35rem" }}>
          <span
            style={{
              display: "inline-block",
              background: "#FFFBEB",
              color: "#92400E",
              border: "1px solid #FCD34D",
              padding: "4px 10px",
              borderRadius: "6px",
              fontSize: "0.75rem",
              fontWeight: 800,
              textTransform: "uppercase",
            }}
          >
            Clinical Decision Support · PROVISIONAL - NOT FOR CLINICAL USE
          </span>
          {onOpenBrandingModal && (
            <button
              type="button"
              className="pgx-no-print"
              onClick={onOpenBrandingModal}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "0.35rem",
                background: "transparent",
                border: "1px dashed #94A3B8",
                color: "#475569",
                borderRadius: "5px",
                padding: "2px 8px",
                fontSize: "0.74rem",
                fontWeight: 700,
                cursor: "pointer",
              }}
            >
              <Edit2 size={12} />
              {hasCustomCenter ? "Edit Center Branding" : "Set Hospital / Lab Branding"}
            </button>
          )}
        </div>
      </div>

      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: "1rem",
          paddingBottom: "1rem",
          marginBottom: "1.5rem",
          borderBottom: "2px solid #5638B7",
        }}
      >
        <div>
          <span style={{ fontSize: "1.85rem", fontWeight: 900, color: "#5638B7", letterSpacing: "-0.02em", display: "block" }}>
            PHARMACOGENOMICS REPORT
          </span>
          <div style={{ fontSize: "0.86rem", color: "#64748B", marginTop: "0.2rem" }}>{subtitle}</div>
        </div>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: "0.5rem",
            background: "#F8FAFC",
            padding: "0.5rem 1rem",
            borderRadius: "8px",
            border: "1px solid #CBD5E1",
          }}
        >
          <User size={18} color="#0F172A" />
          <span style={{ fontWeight: 700, fontSize: "0.95rem", color: "#0F172A" }}>
            PATIENT: {patientName || "Not Recorded"}
          </span>
        </div>
      </div>

      <div
        style={{
          marginBottom: "2rem",
          padding: "1.35rem 1.5rem",
          background: "#F0FDF4",
          border: "1.5px solid #A7F3D0",
          borderRadius: "10px",
        }}
      >
        <h2
          style={{
            fontSize: "1.45rem",
            fontWeight: 900,
            color: "#064E3B",
            margin: "0 0 1rem 0",
          }}
        >
          {REPORT_DISCLAIMER.title}
        </h2>

        <div style={{ display: "flex", flexDirection: "column", gap: "0.9rem" }}>
          {REPORT_DISCLAIMER.sections.map((sec, idx) => (
            <div key={idx} style={{ lineHeight: 1.58 }}>
              <h3 style={{ fontWeight: 800, fontSize: "1.02rem", color: "#0F172A", margin: "0 0 0.25rem 0" }}>
                {sec.heading}
              </h3>
              {sec.body && (
                <p style={{ margin: "0.15rem 0", fontSize: "0.88rem", color: "#334155" }}>{sec.body}</p>
              )}
              {sec.paragraphs &&
                sec.paragraphs.map((p, pIdx) => (
                  <p key={pIdx} style={{ margin: "0.25rem 0", fontSize: "0.88rem", color: "#334155" }}>
                    {p}
                  </p>
                ))}
            </div>
          ))}
        </div>
      </div>
      <div className="pgx-page-break" style={{ pageBreakBefore: "always", breakBefore: "page" }} />
    </div>
  );
}
