import React from "react";
import { Link } from "react-router-dom";
import { FileClock, History, ShieldCheck, Upload } from "lucide-react";

const cards = [
  { to: "/admin/users", label: "User Access Control", icon: ShieldCheck, text: "Manage roles and clinical module permissions." },
  { to: "/admin/uploads", label: "Upload History", icon: Upload, text: "Review recent data-import activity." },
  { to: "/admin/audit", label: "Audit Trail", icon: History, text: "Review clinical workflow audit events." },
];

export default function AdminOverview() {
  return (
    <section className="uam-page-container">
      <div className="uam-header-card">
        <div className="uam-header-left">
          <div className="uam-header-icon-box"><FileClock size={28} className="uam-header-icon" /></div>
          <div>
            <div className="uam-header-badge">Platform Administration</div>
            <h1 className="uam-title">Administration Console</h1>
            <p className="uam-subtitle">Review access, imports, and compliance activity using the existing clinical APIs.</p>
          </div>
        </div>
      </div>
      <div className="uam-split-grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))" }}>
        {cards.map(({ to, label, icon: Icon, text }) => (
          <Link key={to} to={to} className="uam-user-list-card" style={{ textDecoration: "none", color: "inherit" }}>
            <Icon size={24} color="#059669" />
            <h3>{label}</h3>
            <p>{text}</p>
          </Link>
        ))}
      </div>
    </section>
  );
}
