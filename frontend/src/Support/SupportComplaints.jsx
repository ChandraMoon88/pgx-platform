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
import { apiFetch } from "../api";
import { useAuth } from "../context/AuthContext";

function _normalizeTicket(raw) {
  return {
    id: raw.id,
    userId: raw.user_id ?? raw.userId,
    userName: raw.user_name || raw.userName || "Attending Clinician",
    userEmail: raw.user_email || raw.userEmail || "",
    subject: raw.subject || "",
    category: raw.category || "Technical Issue / Question",
    priority: raw.priority || "Standard",
    message: raw.message || "",
    status: raw.status || "Pending Admin Review",
    adminReply: raw.admin_reply ?? raw.adminReply ?? "",
    createdAt: raw.created_at || raw.createdAt || new Date().toISOString(),
    resolvedAt: raw.resolved_at || raw.resolvedAt || null,
  };
}

export default function SupportComplaints() {
  const { user, token, isAdmin } = useAuth();

  const [tickets, setTickets] = useState([]);
  const [errorMsg, setErrorMsg] = useState("");
  const [subject, setSubject] = useState("");
  const [category, setCategory] = useState("Technical Issue / Bug Report");
  const [priority, setPriority] = useState("Standard");
  const [message, setMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [successMsg, setSuccessMsg] = useState("");
  const [adminReplyText, setAdminReplyText] = useState({});

  useEffect(() => {
    try {
      localStorage.removeItem("pgx_support_tickets");
    } catch {
      /* ignore storage access errors */
    }
    if (!token) return;
    let active = true;
    (async () => {
      try {
        const res = await apiFetch("/api/support/tickets", {}, token);
        if (res.ok && active) {
          const data = await res.json();
          setTickets((data.tickets || []).map(_normalizeTicket));
        }
      } catch {
        if (active) setErrorMsg("Unable to load support tickets from the server.");
      }
    })();
    return () => {
      active = false;
    };
  }, [token]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!subject.trim() || subject.trim().length < 3) {
      setErrorMsg("Subject must be at least 3 characters long.");
      return;
    }
    if (!message.trim() || message.trim().length < 5) {
      setErrorMsg("Please provide a detailed inquiry message (at least 5 characters).");
      return;
    }

    setSubmitting(true);
    setErrorMsg("");
    try {
      const res = await apiFetch(
        "/api/support/tickets",
        {
          method: "POST",
          body: JSON.stringify({
            subject: subject.trim(),
            category,
            priority,
            message: message.trim(),
          }),
        },
        token
      );
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data?.detail || "Unable to submit support ticket.");
        return;
      }
      if (data?.ticket) {
        setTickets((prev) => [_normalizeTicket(data.ticket), ...prev]);
      }
      setSubject("");
      setMessage("");
      setSuccessMsg("Your message has been delivered to the System Administrator.");
      setTimeout(() => setSuccessMsg(""), 5000);
    } catch {
      setErrorMsg("Unable to deliver support ticket right now.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleAdminReply = async (ticketId) => {
    const reply = (adminReplyText[ticketId] || "").trim();
    if (!reply) return;

    try {
      const res = await apiFetch(
        `/api/support/tickets/${ticketId}/reply`,
        {
          method: "PATCH",
          body: JSON.stringify({
            admin_reply: reply,
            status: "Resolved & Answered",
          }),
        },
        token
      );
      if (res.ok) {
        const data = await res.json();
        const updated = _normalizeTicket(data.ticket);
        setTickets((prev) => prev.map((t) => (t.id === ticketId ? updated : t)));
        setAdminReplyText((prev) => ({ ...prev, [ticketId]: "" }));
      }
    } catch {
      setErrorMsg("Unable to record administrator reply.");
    }
  };

  const visibleTickets = isAdmin
    ? tickets
    : tickets.filter((t) => t.userId === user?.id || t.userEmail === user?.email);

  return (
    <div className="pgx-min-0" style={{ maxWidth: "1200px", margin: "0 auto", padding: "1.25rem 1rem 3rem" }}>
      <div className="pgx-flex-bar" style={{
        background: "linear-gradient(135deg, #064E3B 0%, #065F46 100%)",
        borderRadius: "12px",
        padding: "1.25rem 1.25rem",
        color: "#FFFFFF",
        boxShadow: "0 4px 12px rgba(6, 78, 59, 0.2)",
        marginBottom: "1.5rem",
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

      {errorMsg && (
        <div role="alert" style={{
          background: "#FEF2F2",
          border: "1.5px solid #DC2626",
          color: "#991B1B",
          borderRadius: "8px",
          padding: "0.85rem 1.25rem",
          marginBottom: "1rem",
          fontWeight: 700
        }}>
          {errorMsg}
        </div>
      )}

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

      <div className={isAdmin ? "" : "pgx-grid-2"} style={isAdmin ? { display: "grid", gridTemplateColumns: "1fr", gap: "1.75rem" } : { gap: "1.75rem" }}>
        {!isAdmin && (
          <div style={{
            background: "var(--surface-card)",
            border: "1.5px solid var(--border-subtle)",
            borderRadius: "12px",
            padding: "1.75rem",
            boxShadow: "0 2px 6px rgba(0,0,0,0.03)"
          }}>
            <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "1rem", paddingBottom: "0.75rem", borderBottom: "1px solid var(--border-subtle)" }}>
              <Send size={18} color="#065F46" />
              <h2 style={{ fontSize: "1.2rem", fontWeight: 900, color: "var(--text-primary)", margin: 0 }}>
                Submit New Complaint / Inquiry
              </h2>
            </div>

            <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
              <div
                data-testid="support-phi-warning"
                role="note"
                style={{
                  background: "#FFFBEB",
                  border: "1px solid #F59E0B",
                  color: "#92400E",
                  borderRadius: "8px",
                  padding: "0.75rem 0.9rem",
                  fontSize: "0.82rem",
                  fontWeight: 700
                }}
              >
                Privacy Notice: Do not enter patient names, MRNs, DOBs, or identifiable protected health information (PHI).
              </div>
              <div>
                <label style={{ display: "block", fontSize: "0.82rem", fontWeight: 800, color: "var(--text-secondary)", marginBottom: "0.35rem" }}>
                  Query Category *
                </label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  style={{
                    width: "100%",
                    padding: "0.65rem 0.85rem",
                    borderRadius: "6px",
                    border: "1px solid var(--border-subtle)",
                    fontSize: "0.88rem",
                    fontWeight: 600,
                    background: "var(--surface-elevated)",
                    color: "var(--text-primary)"
                  }}
                >
                  <option value="Technical Issue / Bug Report">Technical Issue / Bug Report</option>
                  <option value="Clinical Report & Data Query">Clinical Report &amp; Data Query</option>
                  <option value="Account & Diagnostic Center Inquiry">Account &amp; Diagnostic Center Inquiry</option>
                  <option value="Application Feedback / Suggestion">Application Feedback / Suggestion</option>
                  <option value="General Complaint or Inquiry">General Complaint or Inquiry</option>
                </select>
              </div>

              <div>
                <label style={{ display: "block", fontSize: "0.82rem", fontWeight: 800, color: "var(--text-secondary)", marginBottom: "0.35rem" }}>
                  Subject / Summary *
                </label>
                <input
                  type="text"
                  placeholder="e.g. Issue uploading genomic file or query regarding clinical report"
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  style={{
                    width: "100%",
                    padding: "0.65rem 0.85rem",
                    borderRadius: "6px",
                    border: "1px solid var(--border-subtle)",
                    fontSize: "0.88rem",
                    boxSizing: "border-box"
                  }}
                  required
                />
              </div>

              <div>
                <label style={{ display: "block", fontSize: "0.82rem", fontWeight: 800, color: "var(--text-secondary)", marginBottom: "0.35rem" }}>
                  Priority Level
                </label>
                <select
                  value={priority}
                  onChange={(e) => setPriority(e.target.value)}
                  style={{
                    width: "100%",
                    padding: "0.65rem 0.85rem",
                    borderRadius: "6px",
                    border: "1px solid var(--border-subtle)",
                    fontSize: "0.88rem",
                    background: "var(--surface-elevated)"
                  }}
                >
                  <option value="Standard">Standard Priority</option>
                  <option value="High">High Priority (Urgent Patient Case)</option>
                  <option value="Urgent">Critical / System Blocker</option>
                </select>
              </div>

              <div>
                <label style={{ display: "block", fontSize: "0.82rem", fontWeight: 800, color: "var(--text-secondary)", marginBottom: "0.35rem" }}>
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
                    border: "1px solid var(--border-subtle)",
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

        <div style={{
          background: "var(--surface-card)",
          border: "1.5px solid var(--border-subtle)",
          borderRadius: "12px",
          padding: "1.75rem",
          boxShadow: "0 2px 6px rgba(0,0,0,0.03)"
        }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "1rem", paddingBottom: "0.75rem", borderBottom: "1px solid var(--border-subtle)" }}>
            <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
              <Clock size={18} color="#065F46" />
              <h2 style={{ fontSize: "1.2rem", fontWeight: 900, color: "var(--text-primary)", margin: 0 }}>
                {isAdmin ? "All Clinician Inquiries & Complaints" : "Your Queries & Admin Responses"}
              </h2>
            </div>
            <span style={{ fontSize: "0.8rem", fontWeight: 800, background: "var(--surface-interactive)", color: "var(--text-secondary)", padding: "0.2rem 0.65rem", borderRadius: "9999px" }}>
              {visibleTickets.length} Total
            </span>
          </div>

          {visibleTickets.length === 0 ? (
            <div style={{ textAlign: "center", padding: "3rem 1rem", color: "var(--text-tertiary)" }}>
              <LifeBuoy size={36} color="#CBD5E1" style={{ marginBottom: "0.75rem" }} />
              <div style={{ fontWeight: 800, fontSize: "1rem", color: "var(--text-primary)" }}>No complaints or queries filed yet</div>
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
                      border: "1.5px solid var(--border-subtle)",
                      borderRadius: "10px",
                      padding: "1.25rem",
                      background: isResolved ? "#FAFDFB" : "#FFFDF9"
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "0.5rem", flexWrap: "wrap", gap: "0.5rem" }}>
                      <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                        <span style={{ fontSize: "0.75rem", fontWeight: 800, background: "#E2E8F0", color: "var(--text-secondary)", padding: "0.15rem 0.5rem", borderRadius: "4px" }}>
                          {t.id}
                        </span>
                        <span style={{ fontSize: "0.75rem", fontWeight: 800, color: "#065F46", background: "var(--accent-soft)", border: "1px solid #A7F3D0", padding: "0.15rem 0.55rem", borderRadius: "4px" }}>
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

                    <h3 style={{ fontSize: "1.05rem", fontWeight: 900, color: "var(--text-primary)", margin: "0.25rem 0 0.4rem" }}>
                      {t.subject}
                    </h3>
                    <p style={{ fontSize: "0.88rem", color: "var(--text-secondary)", margin: "0 0 0.75rem", lineHeight: 1.5 }}>
                      {t.message}
                    </p>

                    <div style={{ fontSize: "0.78rem", color: "var(--text-tertiary)", display: "flex", gap: "1rem", marginBottom: "0.75rem" }}>
                      <span>Submitted by: <strong>{t.userName}</strong> ({t.userEmail})</span>
                      <span>·</span>
                      <span>{new Date(t.createdAt).toLocaleDateString()} at {new Date(t.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</span>
                    </div>

                    {t.adminReply && (
                      <div style={{
                        background: "var(--accent-soft)",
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

                    {isAdmin && !isResolved && (
                      <div style={{ marginTop: "1rem", paddingTop: "0.85rem", borderTop: "1px dashed var(--border-subtle)" }}>
                        <div style={{ fontSize: "0.82rem", fontWeight: 800, color: "var(--text-primary)", marginBottom: "0.4rem" }}>
                          Admin Actions &amp; Reply:
                        </div>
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
                              border: "1px solid var(--border-subtle)",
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

