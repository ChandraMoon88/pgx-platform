import React, { useState, useEffect } from "react";
import { Link, Outlet, useNavigate, useLocation } from "react-router-dom";
import {
  Activity,
  AlertTriangle,
  Award,
  BookOpen,
  Camera,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Database,
  Dna,
  FileCheck2,
  FileClock,
  FileText,
  FlaskConical,
  History,
  Home as HomeIcon,
  Layers,
  LayoutDashboard,
  Lock,
  LogIn,
  LogOut,
  MessageSquareText,
  Menu,
  Pill,
  Search,
  Settings as SettingsIcon,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  Sparkles,
  Stethoscope,
  Target,
  User,
  UserCheck,
  UserPlus,
  UtensilsCrossed,
  X
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { useMedications } from "../context/MedicationContext";
import UserProfileModal from "./UserProfileModal";
import { t } from "../i18n";
import "./Layout.css";

const CLINICAL_NAV_GROUPS = [
  {
    group: "HOME",
    items: [
      {
        path: "/clinical-cds?stage=census",
        label: "Worklist",
        icon: Activity,
        moduleKey: "census",
      },
    ],
  },
  {
    group: "Pharmacogenomics",
    items: [
      {
        path: "/register",
        label: "Patient Demographics",
        icon: UserCheck,
        moduleKey: "demographics",
      },
      {
        path: "/pgx-report",
        label: "Gene-to-Drug Profile Analyzer",
        icon: Dna,
        moduleKey: "gene_to_drug",
      },
      {
        path: "/drug-to-gene-report",
        label: "Drug-to-Gene CDS Report",
        icon: FileText,
        moduleKey: "drug_to_gene",
      },
    ],
  },
  {
    group: "CLINICAL DECISION & REPORTING",
    i18nKey: "clinical_decision_reporting",
    items: [
      {
        path: "/clinical-cds",
        label: "Clinical Decision Support",
        icon: ShieldAlert,
        moduleKey: "clinical_cds",
      },
    ],
  },
  {
    group: "MEDICATION SAFETY",
    items: [
      {
        path: "/workspace?tab=interactions",
        label: "Drug Interactions",
        icon: Layers,
        moduleKey: "ddi",
      },
      {
        path: "/workspace?tab=adr",
        label: "Adverse Reaction (ADR) Checker",
        icon: AlertTriangle,
        moduleKey: "adr_checker",
      },
    ],
  },
  {
    group: "DRUG DISCOVERY",
    items: [
      {
        path: "/translational-research?page=dossier",
        label: "Compound Dossier",
        icon: FileText,
        moduleKey: "translational_research",
      },
      {
        path: "/translational-research?page=target",
        label: "Target & Pathway",
        icon: Target,
        moduleKey: "translational_research",
      },
      {
        path: "/translational-research?page=ddi",
        label: "Drug–Drug Interaction",
        icon: Layers,
        moduleKey: "translational_research",
      },
      {
        path: "/translational-research?page=dgi",
        label: "Drug–Gene Interaction",
        icon: Dna,
        moduleKey: "translational_research",
      },
      {
        path: "/translational-research?page=pkpd",
        label: "PK / PD",
        icon: Activity,
        moduleKey: "translational_research",
      },
      {
        path: "/translational-research?page=safety",
        label: "Safety & Toxicity",
        icon: ShieldAlert,
        moduleKey: "translational_research",
      },
      {
        path: "/translational-research?page=report",
        label: "Research Report",
        icon: Award,
        moduleKey: "translational_research",
      },
      {
        path: "/translational-research?page=primer",
        label: "DDI vs DGI Primer",
        icon: BookOpen,
        moduleKey: "translational_research",
      },
    ],
  },
];

export default function Layout() {
  const navigate = useNavigate();
  const location = useLocation();
  const { user, registration, isAuthenticated, isAdmin, hasAccess, logout } = useAuth();
  const { clearAll } = useMedications();

  const [collapsed, setCollapsed] = useState(() => {
    return localStorage.getItem("pgx_sidebar_collapsed") === "true";
  });
  const [mobileOpen, setMobileOpen] = useState(false);
  const [showProfileModal, setShowProfileModal] = useState(false);

  const [pendingSignoffCount, setPendingSignoffCount] = useState(() => {
    try {
      const raw = localStorage.getItem("pgx_cds_cases_v1");
      if (!raw) return 1;
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return 1;
      return parsed.filter((c) => c.caseStatus === "Pending sign-off" || c.caseStatus === "Pending Sign-off").length;
    } catch {
      return 1;
    }
  });

  useEffect(() => {
    const refreshCount = () => {
      try {
        const raw = localStorage.getItem("pgx_cds_cases_v1");
        if (!raw) {
          setPendingSignoffCount(1);
          return;
        }
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          const count = parsed.filter((c) => c.caseStatus === "Pending sign-off" || c.caseStatus === "Pending Sign-off").length;
          setPendingSignoffCount(count);
        }
      } catch {
        setPendingSignoffCount(0);
      }
    };
    window.addEventListener("storage", refreshCount);
    window.addEventListener("pgx_case_updated", refreshCount);
    return () => {
      window.removeEventListener("storage", refreshCount);
      window.removeEventListener("pgx_case_updated", refreshCount);
    };
  }, []);

  useEffect(() => {
    localStorage.setItem("pgx_sidebar_collapsed", collapsed);
  }, [collapsed]);

  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname, location.search]);

  useEffect(() => {
    const currentUrl = `${window.location.pathname}${window.location.search}${window.location.hash}`;
    window.history.replaceState({ pgxApp: true }, "", currentUrl);
    const keepNavigationInApp = () => {
      if (!window.history.state?.pgxApp) {
        window.history.pushState({ pgxApp: true }, "", window.location.href);
      }
    };
    window.addEventListener("popstate", keepNavigationInApp);
    return () => window.removeEventListener("popstate", keepNavigationInApp);
  }, []);

  const endSession = () => {
    logout();
    clearAll();
    navigate("/");
  };

  const isItemActive = (path) => {
    const [targetPath, targetQuery] = path.split("?");
    const currentPath = location.pathname;
    const currentQuery = location.search.replace("?", "");

    if (targetPath === "/register") {
      if (currentPath === "/register") return true;
      if (currentPath === "/workspace" && currentQuery.includes("tab=meds")) return true;
      return false;
    }

    if (targetPath === "/translational-research") {
      if (currentPath !== "/translational-research") return false;
      const currentPage = new URLSearchParams(location.search).get("page") || "dossier";
      const targetPage = targetQuery ? new URLSearchParams(targetQuery).get("page") : "dossier";
      if ((targetPage === "target" || targetPage === "target_pathway") && (currentPage === "target" || currentPage === "target_pathway")) {
        return true;
      }
      return currentPage === targetPage;
    }

    if (targetQuery) {
      return currentPath === targetPath && currentQuery.includes(targetQuery);
    }
    return currentPath === targetPath && (!currentQuery || (currentPath !== "/clinical-cds" && currentPath !== "/translational-research"));
  };

  const displayName = registration?.name || user?.name || user?.email || "Attending Physician";

  const homeItem = isAdmin
    ? {
        path: "/admin",
        label: "Admin Dashboard",
        icon: LayoutDashboard,
        moduleKey: "admin",
      }
    : {
        path: "/dashboard",
        label: "Clinical Dashboard",
        icon: LayoutDashboard,
        moduleKey: "dashboard",
      };

  const homeItems = [homeItem];

  const navGroupsWithRoleHome = [
    {
      group: "HOME",
      items: homeItems,
    },
    ...CLINICAL_NAV_GROUPS.filter((g) => g.group !== "HOME" && g.group !== "PATIENT INTAKE"),
  ];

  const accessibleGroups = isAdmin
    ? navGroupsWithRoleHome
    : navGroupsWithRoleHome
        .map((groupObj) => ({
          ...groupObj,
          items: groupObj.items.filter((item) => hasAccess(item.moduleKey)),
        }))
        .filter((groupObj) => groupObj.items.length > 0);

  const adminGroup = isAdmin
    ? [
        {
          group: "Platform Administration",
          items: [
            {
              path: "/admin/users",
              label: "User Access Control",
              icon: ShieldCheck,
              badge: "Admin",
              moduleKey: "admin",
            },
            {
              path: "/admin/uploads",
              label: "Data Imports",
              icon: Database,
              badge: "Admin",
              moduleKey: "admin",
            },
            {
              path: "/admin/audit",
              label: "Clinical Audit Trail",
              icon: History,
              badge: "Admin",
              moduleKey: "admin",
            },
            {
              path: "/admin/settings",
              label: "Platform Settings",
              icon: SettingsIcon,
              badge: "Admin",
              moduleKey: "admin",
            },
            {
              path: "/admin/kba",
              label: "Knowledge Base Admin",
              icon: Sliders,
              badge: "Admin",
              moduleKey: "admin",
            },
          ],
        },
      ]
    : [];

  const supportGroup = [
    {
      group: "COMMUNICATIONS & HELP",
      items: [
        {
          path: "/support",
          label: "Complaints & Help to Admin",
          icon: MessageSquareText,
          moduleKey: "support",
        },
      ],
    },
  ];

  const allNavGroups = [...accessibleGroups, ...supportGroup, ...adminGroup];

  const getBreadcrumbTitle = () => {
    const p = location.pathname;
    const q = location.search;

    if (p === "/support") return "Complaints & Inquiries to Administrator";
    if (p === "/admin/users") return "User Role & Module Access Rights";
    if (p === "/admin") return "Administration Console";
    if (p === "/admin/uploads") return "Data Imports & History";
    if (p === "/admin/audit") return "Clinical Audit Trail";
    if (p === "/admin/settings") return "Enterprise Platform Settings";
    if (p === "/admin/kba") return "Knowledge Base Administration";
    if (p === "/clinical-cds") {
      if (q.includes("page=patient")) return "Patient Profile & Context";
      if (q.includes("page=specialty")) return "Therapeutic Specialization & Indication";
      if (q.includes("page=medications")) return "Medication Intake & Screening";
      if (q.includes("page=labs")) return "Diagnostic Labs & Biomarkers";
      if (q.includes("page=phenotype")) return "Phenotype Translation";
      if (q.includes("page=advisory")) return "Clinical Decision Advisory";
      if (q.includes("page=signoff") || q.includes("stage=signoff")) return "Review & Sign-Off";
      if (q.includes("page=reports") || q.includes("stage=reports")) return "Reports & Patient Outputs";
      return "Clinical Decision Support";
    }
    if (p === "/translational-research") {
      if (q.includes("page=target_pathway") || q.includes("page=target")) return "Target & Pathway";
      if (q.includes("page=ddi")) return "Drug–Drug Interaction";
      if (q.includes("page=dgi")) return "Drug–Gene Interaction";
      if (q.includes("page=pkpd")) return "PK / PD";
      if (q.includes("page=safety")) return "Safety & Toxicity";
      if (q.includes("page=report")) return "Research Report";
      if (q.includes("page=primer")) return "DDI vs DGI Primer";
      return "Compound Dossier";
    }
    if (p === "/drug-to-gene-report") return "Drug-to-Gene PGx CDS Report Generator";
    if (p === "/pgx-monographs") return "Drug-to-Gene Monographs (62,918 Rules)";
    if (p === "/register") return "Patient Demographics";
    if (p === "/workspace") {
      if (q.includes("tab=meds")) return "Patient Intake & Medication Reconciliation";
      if (q.includes("tab=interactions")) return "Multi-Drug DDI Safety Analysis";
      if (q.includes("tab=food")) return "Drug-Food & Dietary Safety";
      if (q.includes("tab=adr") || q.includes("tab=symptoms")) return "Adverse Reaction (ADR) Checker";
      return "Medication Safety Workspace";
    }
    if (p === "/pgx-report") return "Gene-to-Drug Profile Analyzer";
    if (p === "/find-drugs" || p === "/results") return "Formulary Directory (644,177 Products)";
    return "Clinical Portal Home";
  };

  return (
    <div className={`app-shell ${collapsed ? "sidebar-collapsed" : ""}`}>
      
      {mobileOpen && (
        <div className="mobile-overlay" onClick={() => setMobileOpen(false)} />
      )}

      <aside className={`app-sidebar ${mobileOpen ? "mobile-open" : ""}`}>
        
        <div className="sidebar-brand-box">
          <Link to="/" className="sidebar-brand-link">
            <div className="brand-logo-icon" style={{ background: "#ffffff", border: "1px solid #e2e8f0", padding: "2px" }}>
              <img src="/tectum-logo.png" alt="Tectum Logo" style={{ width: 22, height: 22, objectFit: "contain" }} />
            </div>
            {!collapsed && (
              <div className="brand-text-wrap">
                <span className="brand-main">Tectum Techno Space</span>
                <span className="brand-sub">PharmaSafe PGx™ CDS</span>
              </div>
            )}
          </Link>
          <button
            className="sidebar-collapse-btn"
            onClick={() => setCollapsed(!collapsed)}
            title={collapsed ? "Expand Sidebar" : "Collapse Sidebar"}
          >
            {collapsed ? <ChevronRight size={16} /> : <ChevronLeft size={16} />}
          </button>
        </div>

        <div className="sidebar-nav-scroll">

          {!isAuthenticated && !collapsed && (
            <div style={{
              margin: "12px 14px",
              padding: "16px 14px",
              background: "#ffffff",
              border: "1.5px solid #cbd5e1",
              borderRadius: "10px",
              display: "flex",
              flexDirection: "column",
              gap: "10px",
              boxShadow: "0 1px 3px rgba(0,0,0,0.03)"
            }}>
              <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                <ShieldAlert size={14} color="#059669" />
                <span style={{ fontSize: "11px", fontWeight: 700, color: "#047857", textTransform: "uppercase", letterSpacing: "0.5px" }}>
                  Clinical Authentication
                </span>
              </div>
              <p style={{ margin: 0, fontSize: "12px", color: "#475569", lineHeight: 1.45 }}>
                Clinical modules are protected. Sign in or register to access your authorized modules.
              </p>
              <button
                onClick={() => navigate("/login")}
                style={{
                  background: "#059669",
                  color: "#ffffff",
                  border: "none",
                  borderRadius: "6px",
                  padding: "8px 12px",
                  fontSize: "12.5px",
                  fontWeight: 600,
                  cursor: "pointer",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: "6px"
                }}
              >
                <LogIn size={13} />
                <span>Clinician Sign In</span>
              </button>
              <button
                onClick={() => navigate("/signup")}
                style={{
                  background: "#ffffff",
                  color: "#059669",
                  border: "1px solid #cbd5e1",
                  borderRadius: "6px",
                  padding: "7px 12px",
                  fontSize: "12px",
                  fontWeight: 600,
                  cursor: "pointer",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: "6px"
                }}
              >
                <UserPlus size={13} />
                <span>Create Account</span>
              </button>
            </div>
          )}

          {allNavGroups.map((groupObj, gIdx) => (
            <div key={gIdx} className="nav-group">
              {!collapsed && (
                <div
                  className="nav-group-header"
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    paddingRight: "6px"
                  }}
                >
                  <span>{groupObj.i18nKey ? t(groupObj.i18nKey, groupObj.group) : groupObj.group}</span>
                  {groupObj.group === "CLINICAL DECISION & REPORTING" && pendingSignoffCount > 0 && (
                    <span
                      style={{
                        background: "#059669",
                        color: "#ffffff",
                        fontSize: "10.5px",
                        fontWeight: 800,
                        padding: "2px 7px",
                        borderRadius: "10px",
                        lineHeight: 1
                      }}
                      title={`${pendingSignoffCount} cases waiting for sign-off`}
                    >
                      {pendingSignoffCount}
                    </span>
                  )}
                </div>
              )}
              {collapsed && <div className="nav-group-divider" />}

              {groupObj.items.map((item, iIdx) => {
                const IconComponent = item.icon;
                const active = isItemActive(item.path);
                const isAllowed = !item.moduleKey || hasAccess(item.moduleKey);

                return (
                  <Link
                    key={iIdx}
                    to={item.path}
                    className={`nav-link ${active ? "active" : ""} ${!isAllowed ? "locked" : ""}`}
                    title={collapsed ? `${item.label}${!isAllowed ? " (Restricted Access)" : ""}` : undefined}
                  >
                    <IconComponent size={18} className="nav-icon" />
                    {!collapsed && (
                      <div className="nav-label-wrap">
                        <div className="nav-title-row">
                          <span className="nav-label">{item.label}</span>
                          {item.badge && <span className="nav-badge">{item.badge}</span>}
                          {item.path === "/clinical-cds" && pendingSignoffCount > 0 && isAllowed && (
                            <span className="nav-badge" style={{ background: "#059669", color: "#ffffff", marginLeft: "auto" }}>
                              {pendingSignoffCount}
                            </span>
                          )}
                          {!isAllowed ? (
                            <span style={{ marginLeft: "auto", display: "inline-flex", alignItems: "center" }} title="Authorization Required">
                              <Lock size={12} color="#94A3B8" />
                            </span>
                          ) : (
                            groupObj.group === "DRUG DISCOVERY" && (
                              <span style={{ marginLeft: "auto", display: "inline-flex", alignItems: "center" }} title="Complete">
                                <CheckCircle2 size={13} color="#059669" />
                              </span>
                            )
                          )}
                        </div>
                      </div>
                    )}
                  </Link>
                );
              })}
            </div>
          ))}
        </div>

        <div className="sidebar-footer">

          {isAuthenticated ? (
            <div className="sidebar-user-card">
              <div className="user-avatar">
                {isAdmin ? <Shield size={15} /> : <User size={15} />}
              </div>
              {!collapsed && (
                <div className="user-info">
                  <span className="user-name" title={displayName}>{displayName}</span>
                  <span className="user-role">{isAdmin ? "System Administrator" : "Clinical Prescriber"}</span>
                </div>
              )}
              <button className="user-logout-btn" onClick={endSession} title="Sign Out">
                <LogOut size={15} />
              </button>
            </div>
          ) : (
            <button className="sidebar-login-btn" onClick={() => navigate("/login")}>
              <LogIn size={15} />
              {!collapsed && <span>Clinician Sign In</span>}
            </button>
          )}
        </div>
      </aside>

      <div className="app-main-wrap">
        
        <header className="app-top-header">
          <div className="header-left">
            <button
              className="mobile-menu-trigger"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation menu"
            >
              <Menu size={20} />
            </button>

            <div className="header-breadcrumbs">
              <span className="breadcrumb-hospital">PharmaSafe Hospital Network</span>
              <span className="breadcrumb-sep">/</span>
              <span className="breadcrumb-active">{getBreadcrumbTitle()}</span>
            </div>
          </div>

          <div className="header-right" style={{ display: "flex", alignItems: "center", gap: "0.65rem" }}>
            {isAuthenticated ? (
              <>
                
                <button
                  type="button"
                  onClick={() => setShowProfileModal(true)}
                  title="View and edit profile details"
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: "0.55rem",
                    background: "#FFFFFF",
                    border: "1.5px solid #CBD5E1",
                    borderRadius: "9999px",
                    padding: "0.3rem 0.8rem 0.3rem 0.4rem",
                    cursor: "pointer",
                    boxShadow: "0 1px 3px rgba(0,0,0,0.06)",
                    transition: "all 0.15s ease",
                  }}
                >
                  <div style={{
                    width: "28px",
                    height: "28px",
                    borderRadius: "50%",
                    background: isAdmin ? "#ECFDF5" : "#EEF2FF",
                    border: `1.5px solid ${isAdmin ? "#10B981" : "#6366F1"}`,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    overflow: "hidden",
                    flexShrink: 0
                  }}>
                    {user?.clinical_center_logo ? (
                      <img src={user.clinical_center_logo} alt="Logo" style={{ width: "100%", height: "100%", objectFit: "contain" }} />
                    ) : isAdmin ? (
                      <Shield size={15} color="#059669" />
                    ) : (
                      <User size={15} color="#4F46E5" />
                    )}
                  </div>
                  <div style={{ textAlign: "left", display: "flex", flexDirection: "column", lineHeight: 1.15 }}>
                    <span style={{ fontSize: "0.8rem", fontWeight: 800, color: "#0F172A", maxWidth: "140px", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      Dr. {displayName}
                    </span>
                    <span style={{ fontSize: "0.68rem", fontWeight: 700, color: "#059669", maxWidth: "140px", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {user?.clinical_center || (isAdmin ? "Administrator" : "View Profile")}
                    </span>
                  </div>
                </button>

                <button
                  className="header-logout-btn"
                  onClick={endSession}
                  title="Logout"
                  aria-label="Logout"
                >
                  <LogOut size={16} />
                  <span>Logout</span>
                </button>
              </>
            ) : (
              <button
                className="header-cds-btn"
                onClick={() => navigate("/login")}
              >
                <LogIn size={15} />
                <span>Clinician Sign In</span>
              </button>
            )}
          </div>
        </header>

        <main className="app-content-body">
          <Outlet />
        </main>
      </div>

      <UserProfileModal
        isOpen={showProfileModal}
        onClose={() => setShowProfileModal(false)}
      />
    </div>
  );
}
