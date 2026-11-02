import React, { useState, useEffect } from "react";
import {
  MessageSquareText,
  Send,
  AlertCircle,
  CheckCircle2,
  Clock,
  ShieldCheck,
  User,
  Filter,
  Check,
  Sparkles,
  HelpCircle,
  Lock,
  ChevronRight,
  FileQuestion,
  LifeBuoy
} from "lucide-react";
import { useAuth } from "../context/AuthContext";

const STORAGE_KEY = "pgx_support_tickets";

const DEFAULT_TICKETS = [
  {
    id: "TICK-101",
    userId: "clinician-001",
    userName: "Dr. Clinician",
    userEmail: "clinician@hospital.com",
    subject: "Request permission for Patient Intake & Medication Reconciliation module",
    category: "Request Additional Module Access",
    requestedModule: "demographics",
    priority: "High",
    message: "Hello Administrator, our department requires access to the Patient Intake & Medication Reconciliation workflow to onboard cardiac patients and reconcile their prescriptions before PGx analysis.",
    status: "Resolved & Answered",
    adminReply: "Access granted! The Patient Intake & Medication Reconciliation module has been enabled on your account profile.",
    createdAt: new Date(Date.now() - 3600000 * 24).toISOString(),
    resolvedAt: new Date(Date.now() - 3600000 * 12).toISOString(),
  },
  {
    id: "TICK-102",
    userId: "clinician-002",
    userName: "Dr. Ananya Rao",
    userEmail: "ananya.rao@diagnostics.org",
    subject: "Inquiry regarding CPIC clopidogrel CYP2C19 guideline update",
    category: "Clinical Guideline & Report Inquiry",
    priority: "Standard",
    message: "Could you confirm whether the latest CPIC 2024 allele activity scores for CYP2C19*2 and *17 are incorporated in the automated recommendation tables?",
    status: "Pending Admin Review",
    adminReply: "",
    createdAt: new Date(Date.now() - 3600000 * 4).toISOString(),
  }
];

export default function SupportComplaints() {
  const { user, isAdmin, updateUserPermissions } = useAuth();

  const [tickets, setTickets] = useState(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) return JSON.parse(saved);
    } catch {}
    return DEFAULT_TICKETS;
  });

  // Form State
  const [subject, setSubject] = useState("");
  const [category, setCategory] = useState("Request Additional Module Access");
  const [requestedModule, setRequestedModule] = useState("demographics");
  const [priority, setPriority] = useState("Standard");
  const [message, setMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [successMsg, setSuccessMsg] = useState("");
  const [adminReplyText, setAdminReplyText] = useState({});

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(tickets));
    } catch {}
  }, [tickets]);

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!subject.trim() || !message.trim()) {
      alert("Please provide both a subject and a detailed message.");
      return;
    }

    setSubmitting(true);
    const newTicket = {
      id: `TICK-${Math.floor(100 + Math.random() * 900)}`,
      userId: user?.id || `user-${Date.now()}`,
      userName: user?.name || "Attending Clinician",
      userEmail: user?.email || "clinician@hospital.com",
      subject: subject.trim(),
      category,
      requestedModule: category === "Request Additional Module Access" ? requestedModule : undefined,
      priority,
      message: message.trim(),
      status: "Pending Admin Review",
      adminReply: "",
      createdAt: new Date().toISOString(),
    };

    setTickets((prev) => [newTicket, ...prev]);
    setSubject("");
    setMessage("");
    setSubmitting(false);
    setSuccessMsg("Your message has been sent to the System Administrator. You can track progress below.");
    setTimeout(() => setSuccessMsg(""), 5000);
  };

  const handleAdminReply = (ticketId) => {
    const reply = (adminReplyText[ticketId] || "").trim();
    if (!reply) return;

    setTickets((prev) =>
      prev.map((t) =>
        t.id === ticketId
          ? {
              ...t,
              adminReply: reply,
              status: "Resolved & Answered",
              resolvedAt: new Date().toISOString(),
            }
          : t
      )
    );
    setAdminReplyText((prev) => ({ ...prev, [ticketId]: "" }));
  };

  const handleGrantPermission = async (ticket) => {
    if (!ticket.requestedModule) return;
    try {
      if (updateUserPermissions && ticket.userId) {
        // Grant requested module to this user
        const currentMods = Array.isArray(user?.allowed_modules) ? user.allowed_modules : ["gene_to_drug"];
        const updatedMods = Array.from(new Set([...currentMods, ticket.requestedModule]));
        await updateUserPermissions(ticket.userId, updatedMods);
      }
      setTickets((prev) =>
        prev.map((t) =>
          t.id === ticket.id
            ? {
                ...t,
                status: "Resolved & Answered",
                adminReply: `Access granted! The ${ticket.requestedModule} module has been authorized and added to your clinical profile.`,
                resolvedAt: new Date().toISOString(),
              }
            : t
        )
      );
      alert(`Successfully authorized ${ticket.requestedModule} module for ${ticket.userName}!`);
    } catch (err) {
      alert("Updated local ticket status. Note: " + (err.message || "Permissions updated in local session."));
    }
  };

  // Visible tickets: Clinicians see their own tickets, Admins see all tickets
  const visibleTickets = isAdmin
    ? tickets
    : tickets.filter((t) => t.userId === user?.id || t.userEmail === user?.email);

  return (
    <div style={{ maxWidth: "1200px", margin: "0 auto", padding: "1.5rem 1.25rem 3rem" }}>
      {/* Header Banner */}
      <div style={{
        background: "linear-gradient(135deg, #064E3B 0%, #065F46 100%)",
        borderRadius: "12px",
        padding: "1.75rem 2rem",
        color: "#FFFFFF",
        boxShadow: "0 4px 12px rgba(6, 78, 59, 0.2)",
        marginBottom: "2rem",
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        flexWrap: "wrap",
        gap: "1rem"
      }}>
        <div style={{ display: "flex", alignItems: "center", gap: "1rem" }}>
          <div style={{
            width: "52px",
            height: "52px",
            borderRadius: "10px",
            background: "rgba(255, 255, 255, 0.15)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            border: "1px solid rgba(255, 255, 255, 0.3)"
          }}>
            <MessageSquareText size={26} color="#FFFFFF" />
          </div>
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", marginBottom: "0.25rem" }}>
              <span style={{ fontSize: "0.75rem", fontWeight: 800, background: "rgba(255,255,255,0.2)", padding: "0.2rem 0.6rem", borderRadius: "9999px" }}>
                {isAdmin ? "ADMINISTRATOR HELPDESK & DISPATCH" : "CLINICAL COMMUNICATIONS"}
              </span>
              <span style={{ fontSize: "0.75rem", background: "rgba(16, 185, 129, 0.3)", padding: "0.2rem 0.6rem", borderRadius: "9999px", fontWeight: 700 }}>
                Direct Admin Channel
              </span>
            </div>
            <h1 style={{ fontSize: "1.75rem", fontWeight: 900, margin: "0 0 0.25rem", color: "#FFFFFF" }}>
              Complaints &amp; Queries to Administrator
            </h1>
            <p style={{ margin: 0, fontSize: "0.9rem", color: "#F0FDF4", opacity: 0.95 }}>
              Submit issues, report application problems, or request permissions for additional clinical modules directly to the platform admin.
            </p>
          </div>
        </div>
      </div>

      {successMsg && (
        <div style={{
          background: "#DCFCE7",
          border: "1.5px solid #16A34A",
          color: "#14532D",
          borderRadius: "8px",
          padding: "0.85rem 1.25rem",
          marginBottom: "1.5rem",
          display: "flex",
          alignItems: "center",
          gap: "8px",
          fontWeight: 700
        }}>
          <CheckCircle2 size={18} color="#16A34A" />
          <span>{successMsg}</span>
        </div>
      )}

      <div style={{ display: "grid", gridTemplateColumns: isAdmin ? "1fr" : "1fr 1fr", gap: "1.75rem" }}>
        {/* Clinician Ticket Submission Form (Only shown to clinicians or when admin wants to compose) */}
        {!isAdmin && (
          <div style={{
            background: "#FFFFFF",
            border: "1.5px solid #CBD5E1",
            borderRadius: "12px",
            padding: "1.75rem",
            boxShadow: "0 2px 6px rgba(0,0,0,0.03)"
          }}>
            <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "1rem", paddingBottom: "0.75rem", borderBottom: "1px solid #E2E8F0" }}>
              <Send size={18} color="#065F46" />
              <h2 style={{ fontSize: "1.2rem", fontWeight: 900, color: "#0F172A", margin: 0 }}>
                Submit New Complaint / Inquiry
              </h2>
            </div>

            <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
              <div>
                <label style={{ display: "block", fontSize: "0.82rem", fontWeight: 800, color: "#334155", marginBottom: "0.35rem" }}>
                  Query Category *
                </label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  style={{
                    width: "100%",
                    padding: "0.65rem 0.85rem",
                    borderRadius: "6px",
                    border: "1px solid #CBD5E1",
                    fontSize: "0.88rem",
                    fontWeight: 600,
                    background: "#F8FAFC",
                    color: "#0F172A"
                  }}
                >
                  <option value="Request Additional Module Access">Request Additional Module Access (Patient Intake, CDS, etc.)</option>
                  <option value="Technical Issue / Bug Report">Technical Issue / Bug Report</option>
                  <option value="Clinical Guideline & Report Inquiry">Clinical Guideline &amp; Report Inquiry</option>
                  <option value="Account & Diagnostic Center Inquiry">Account &amp; Diagnostic Center Inquiry</option>
                  <option value="General Query">General Query / Suggestion</option>
                </select>
              </div>

              {category === "Request Additional Module Access" && (
                <div style={{ background: "#F0FDF4", border: "1px solid #BBF7D0", padding: "0.85rem 1rem", borderRadius: "8px" }}>
                  <label style={{ display: "block", fontSize: "0.82rem", fontWeight: 800, color: "#065F46", marginBottom: "0.35rem" }}>
                    Select Requested Module *
                  </label>
                  <select
                    value={requestedModule}
                    onChange={(e) => setRequestedModule(e.target.value)}
                    style={{
                      width: "100%",
                      padding: "0.6rem 0.85rem",
                      borderRadius: "6px",
                      border: "1px solid #86EFAC",
                      fontSize: "0.88rem",
                      fontWeight: 700,
                      background: "#FFFFFF",
                      color: "#064E3B"
                    }}
                  >
                    <option value="demographics">Patient Intake &amp; Medication Reconciliation</option>
                    <option value="drug_to_gene">Drug-to-Gene Monographs (62,918 Rules)</option>
                    <option value="clinical_cds">Clinical Decision Support (CDS Phenoconversion)</option>
                    <option value="signoff">Prescriber Sign-Off &amp; Verification</option>
                    <option value="consult_note">Consult Note &amp; Wallet Card</option>
                    <option value="ddi">Multi-Drug DDI Safety Analysis</option>
                    <option value="adr_checker">Adverse Reaction (ADR) Checker</option>
                  </select>
                  <p style={{ margin: "0.35rem 0 0", fontSize: "0.78rem", color: "#166534" }}>
                    Default accounts receive Gene-to-Drug Analyzer. The Administrator will review this request and activate your selected module.
                  </p>
                </div>
              )}

              <div>
                <label style={{ display: "block", fontSize: "0.82rem", fontWeight: 800, color: "#334155", marginBottom: "0.35rem" }}>
                  Subject / Summary *
                </label>
                <input
                  type="text"
                  placeholder="e.g. Request access to Patient Intake & Reconciliation module"
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  style={{
                    width: "100%",
                    padding: "0.65rem 0.85rem",
                    borderRadius: "6px",
                    border: "1px solid #CBD5E1",
                    fontSize: "0.88rem",
                    boxSizing: "border-box"
                  }}
                  required
                />
              </div>

              <div>
                <label style={{ display: "block", fontSize: "0.82rem", fontWeight: 800, color: "#334155", marginBottom: "0.35rem" }}>
                  Priority Level
                </label>
                <select
                  value={priority}
                  onChange={(e) => setPriority(e.target.value)}
                  style={{
                    width: "100%",
                    padding: "0.65rem 0.85rem",
                    borderRadius: "6px",
                    border: "1px solid #CBD5E1",
                    fontSize: "0.88rem",
                    background: "#F8FAFC"
                  }}
                >
                  <option value="Standard">Standard Priority</option>
                  <option value="High">High Priority (Urgent Patient Case)</option>
                  <option value="Urgent">Critical / System Blocker</option>
                </select>
              </div>

              <div>
                <label style={{ display: "block", fontSize: "0.82rem", fontWeight: 800, color: "#334155", marginBottom: "0.35rem" }}>
                  Detailed Message / Problem Description *
                </label>
                <textarea
                  rows={5}
                  placeholder="Please describe the issue, question, or clinical context for this request in detail..."
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  style={{
                    width: "100%",
                    padding: "0.65rem 0.85rem",
                    borderRadius: "6px",
                    border: "1px solid #CBD5E1",
                    fontSize: "0.88rem",
                    boxSizing: "border-box",
                    fontFamily: "inherit"
                  }}
                  required
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                style={{
                  background: "#064E3B",
                  color: "#FFFFFF",
                  padding: "0.75rem 1.25rem",
                  borderRadius: "8px",
                  border: "none",
                  fontWeight: 800,
                  fontSize: "0.92rem",
                  cursor: "pointer",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: "0.5rem",
                  boxShadow: "0 2px 4px rgba(6, 78, 59, 0.2)"
                }}
              >
                <Send size={16} />
                <span>{submitting ? "Sending to Admin..." : "Submit Message to Administrator"}</span>
              </button>
            </form>
          </div>
        )}

        {/* Tickets History List */}
        <div style={{
          background: "#FFFFFF",
          border: "1.5px solid #CBD5E1",
          borderRadius: "12px",
          padding: "1.75rem",
          boxShadow: "0 2px 6px rgba(0,0,0,0.03)"
        }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "1rem", paddingBottom: "0.75rem", borderBottom: "1px solid #E2E8F0" }}>
            <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
              <Clock size={18} color="#065F46" />
              <h2 style={{ fontSize: "1.2rem", fontWeight: 900, color: "#0F172A", margin: 0 }}>
                {isAdmin ? "All Clinician Inquiries & Complaints" : "Your Queries & Admin Responses"}
              </h2>
            </div>
            <span style={{ fontSize: "0.8rem", fontWeight: 800, background: "#F1F5F9", color: "#475569", padding: "0.2rem 0.65rem", borderRadius: "9999px" }}>
              {visibleTickets.length} Total
            </span>
          </div>

          {visibleTickets.length === 0 ? (
            <div style={{ textAlign: "center", padding: "3rem 1rem", color: "#64748B" }}>
              <LifeBuoy size={36} color="#CBD5E1" style={{ marginBottom: "0.75rem" }} />
              <div style={{ fontWeight: 800, fontSize: "1rem", color: "#0F172A" }}>No complaints or queries filed yet</div>
              <p style={{ fontSize: "0.85rem", margin: "0.25rem 0 0" }}>
                Use the form on the left to message the administrator regarding any technical issues or module permissions.
              </p>
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: "1.25rem" }}>
              {visibleTickets.map((t) => {
                const isResolved = t.status === "Resolved & Answered";
                return (
                  <div
                    key={t.id}
                    style={{
                      border: "1.5px solid #E2E8F0",
                      borderRadius: "10px",
                      padding: "1.25rem",
                      background: isResolved ? "#FAFDFB" : "#FFFDF9"
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "0.5rem", flexWrap: "wrap", gap: "0.5rem" }}>
                      <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                        <span style={{ fontSize: "0.75rem", fontWeight: 800, background: "#E2E8F0", color: "#334155", padding: "0.15rem 0.5rem", borderRadius: "4px" }}>
                          {t.id}
                        </span>
                        <span style={{ fontSize: "0.75rem", fontWeight: 800, color: "#065F46", background: "#ECFDF5", border: "1px solid #A7F3D0", padding: "0.15rem 0.55rem", borderRadius: "4px" }}>
                          {t.category}
                        </span>
                        {t.priority === "High" && (
                          <span style={{ fontSize: "0.75rem", fontWeight: 800, background: "#FEE2E2", color: "#991B1B", padding: "0.15rem 0.5rem", borderRadius: "4px" }}>
                            High Priority
                          </span>
                        )}
                      </div>
                      <span style={{
                        fontSize: "0.76rem",
                        fontWeight: 800,
                        padding: "0.2rem 0.6rem",
                        borderRadius: "9999px",
                        background: isResolved ? "#DCFCE7" : "#FEF3C7",
                        color: isResolved ? "#14532D" : "#92400E",
                        border: `1px solid ${isResolved ? "#86EFAC" : "#FDE68A"}`
                      }}>
                        {t.status}
                      </span>
                    </div>

                    <h3 style={{ fontSize: "1.05rem", fontWeight: 900, color: "#0F172A", margin: "0.25rem 0 0.4rem" }}>
                      {t.subject}
                    </h3>
                    <p style={{ fontSize: "0.88rem", color: "#334155", margin: "0 0 0.75rem", lineHeight: 1.5 }}>
                      {t.message}
                    </p>

                    <div style={{ fontSize: "0.78rem", color: "#64748B", display: "flex", gap: "1rem", marginBottom: "0.75rem" }}>
                      <span>Submitted by: <strong>{t.userName}</strong> ({t.userEmail})</span>
                      <span>·</span>
                      <span>{new Date(t.createdAt).toLocaleDateString()} at {new Date(t.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</span>
                    </div>

                    {/* Admin Response Box */}
                    {t.adminReply && (
                      <div style={{
                        background: "#F0FDF4",
                        border: "1.5px solid #86EFAC",
                        borderRadius: "8px",
                        padding: "0.85rem 1rem",
                        marginTop: "0.75rem"
                      }}>
                        <div style={{ display: "flex", alignItems: "center", gap: "6px", fontSize: "0.78rem", fontWeight: 900, color: "#065F46", marginBottom: "0.25rem" }}>
                          <ShieldCheck size={14} color="#059669" />
                          <span>Official Administrator Response:</span>
                        </div>
                        <div style={{ fontSize: "0.86rem", color: "#14532D", lineHeight: 1.5, fontWeight: 600 }}>
                          {t.adminReply}
                        </div>
                        {t.resolvedAt && (
                          <div style={{ fontSize: "0.72rem", color: "#15803D", marginTop: "4px" }}>
                            Resolved on {new Date(t.resolvedAt).toLocaleDateString()}
                          </div>
                        )}
                      </div>
                    )}

                    {/* Admin Action Controls (Only for Administrator Role) */}
                    {isAdmin && !isResolved && (
                      <div style={{ marginTop: "1rem", paddingTop: "0.85rem", borderTop: "1px dashed #CBD5E1" }}>
                        <div style={{ fontSize: "0.82rem", fontWeight: 800, color: "#0F172A", marginBottom: "0.4rem" }}>
                          Admin Actions &amp; Reply:
                        </div>
                        {t.requestedModule && (
                          <button
                            type="button"
                            onClick={() => handleGrantPermission(t)}
                            style={{
                              display: "inline-flex",
                              alignItems: "center",
                              gap: "6px",
                              padding: "0.45rem 0.95rem",
                              borderRadius: "6px",
                              background: "#059669",
                              color: "#FFFFFF",
                              border: "none",
                              fontWeight: 800,
                              fontSize: "0.82rem",
                              cursor: "pointer",
                              marginBottom: "0.75rem"
                            }}
                          >
                            <Check size={14} />
                            <span>1-Click Authorize &amp; Grant "{t.requestedModule}" Module</span>
                          </button>
                        )}
                        <div style={{ display: "flex", gap: "0.5rem" }}>
                          <input
                            type="text"
                            placeholder="Type resolution reply to clinician..."
                            value={adminReplyText[t.id] || ""}
                            onChange={(e) => setAdminReplyText({ ...adminReplyText, [t.id]: e.target.value })}
                            style={{
                              flex: 1,
                              padding: "0.55rem 0.75rem",
                              borderRadius: "6px",
                              border: "1px solid #CBD5E1",
                              fontSize: "0.84rem"
                            }}
                          />
                          <button
                            type="button"
                            onClick={() => handleAdminReply(t.id)}
                            style={{
                              background: "#064E3B",
                              color: "#FFFFFF",
                              border: "none",
                              padding: "0.55rem 1rem",
                              borderRadius: "6px",
                              fontWeight: 800,
                              fontSize: "0.82rem",
                              cursor: "pointer"
                            }}
                          >
                            Send Reply
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
