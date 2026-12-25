import React, { useState, useEffect, useRef } from "react";
import { Link, Outlet, useNavigate, useLocation } from "react-router-dom";
import {
  Activity,
  AlertTriangle,
  Award,
  Camera,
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
  Moon,
  Pill,
  Search,
  Settings as SettingsIcon,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  Sparkles,
  Stethoscope,
  Sun,
  Target,
  User,
  UserCheck,
  UserPlus,
  UtensilsCrossed,
  X
} from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import { useAuth } from "../context/AuthContext";
import { useMedications } from "../context/MedicationContext";
import UserProfileModal from "./UserProfileModal";
import CommandPalette from "../components/ui/CommandPalette";
import { useLenis } from "../hooks/useLenis";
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
    ],
  },
];

export default function Layout() {
  const navigate = useNavigate();
  const location = useLocation();
  const { user, isAuthenticated, isAdmin, hasAccess, logout } = useAuth();
  const { clearAll } = useMedications();

  const [collapsed, setCollapsed] = useState(() => {
    return localStorage.getItem("pgx_sidebar_collapsed") === "true";
  });
  const currentPathKey = `${location.pathname}${location.search}`;
  const [mobileOpenPath, setMobileOpenPath] = useState("");
  const mobileOpen = mobileOpenPath === currentPathKey;
  const setMobileOpen = (open) => setMobileOpenPath(open ? currentPathKey : "");
  const [showProfileModal, setShowProfileModal] = useState(false);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const accountMenuRef = useRef(null);
  const [cmdkOpen, setCmdkOpen] = useState(false);
  const [theme, setTheme] = useState(() => {
    try {
      return localStorage.getItem("pgx_theme") === "dark" ? "dark" : "light";
    } catch {
      return "light";
    }
  });
  const [globalSearch, setGlobalSearch] = useState("");
  useLenis();

  useEffect(() => {
    if (typeof document !== "undefined") {
      document.documentElement.dataset.theme = theme;
    }
    try {
      localStorage.setItem("pgx_theme", theme);
    } catch {
      // ignore storage errors
    }
  }, [theme]);

  useEffect(() => {
    if (!accountMenuOpen) return undefined;
    const onDocClick = (e) => {
      if (accountMenuRef.current && !accountMenuRef.current.contains(e.target)) {
        setAccountMenuOpen(false);
      }
    };
    const onKey = (e) => {
      if (e.key === "Escape") setAccountMenuOpen(false);
    };
    document.addEventListener("mousedown", onDocClick);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDocClick);
      document.removeEventListener("keydown", onKey);
    };
  }, [accountMenuOpen]);

  useEffect(() => {
    const onCmdK = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCmdkOpen((open) => !open);
      }
    };
    window.addEventListener("keydown", onCmdK);
    return () => window.removeEventListener("keydown", onCmdK);
  }, []);

  const handleGlobalSearchSubmit = (e) => {
    e.preventDefault();
    const q = globalSearch.trim();
    if (!q) return;
    if (hasAccess("drug_to_gene") || isAdmin) {
      navigate(`/pgx-monographs?q=${encodeURIComponent(q)}`);
    } else {
      navigate(`/find-drugs?search=${encodeURIComponent(q)}`);
    }
  };

  useEffect(() => {
    localStorage.setItem("pgx_sidebar_collapsed", collapsed);
  }, [collapsed]);

  useEffect(() => {
    if (!mobileOpen) return undefined;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (e) => {
      if (e.key === "Escape") setMobileOpenPath("");
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [mobileOpen]);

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

  const displayName = user?.name || user?.email || "Attending Physician";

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
              moduleKey: "admin",
            },
            {
              path: "/admin/uploads",
              label: "Data Imports",
              icon: Database,
              moduleKey: "admin",
            },
            {
              path: "/admin/audit",
              label: "Clinical Audit Trail",
              icon: History,
              moduleKey: "admin",
            },
            {
              path: "/admin/settings",
              label: "Platform Settings",
              icon: SettingsIcon,
              moduleKey: "admin",
            },
            {
              path: "/admin/kba",
              label: "Knowledge Base Admin",
              icon: Sliders,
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

  const filteredSupportGroup = isAdmin
    ? supportGroup
    : supportGroup
        .map((g) => ({
          ...g,
          items: g.items.filter((item) => hasAccess(item.moduleKey)),
        }))
        .filter((g) => g.items.length > 0);

  const allNavGroups = [...accessibleGroups, ...filteredSupportGroup, ...adminGroup];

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
      return "Compound Dossier";
    }
    if (p === "/drug-to-gene-report") return "Drug-to-Gene PGx CDS Report";
    if (p === "/pgx-monographs") return "Drug-to-Gene Monographs & Explorer";
    if (p === "/register") return "Patient Demographics";
    if (p === "/workspace") {
      if (q.includes("tab=meds")) return "Patient Intake & Medication Reconciliation";
      if (q.includes("tab=interactions")) return "Multi-Drug DDI Safety Analysis";
      if (q.includes("tab=food")) return "Drug-Food & Dietary Safety";
      if (q.includes("tab=adr") || q.includes("tab=symptoms")) return "Adverse Reaction (ADR) Checker";
      return "Medication Safety Workspace";
    }
    if (p === "/pgx-report") return "Gene-to-Drug Profile Analyzer";
    if (p === "/find-drugs" || p === "/results") return "Global Formulary Directory";
    return "Clinical Portal Home";
  };

  return (
    <div className={`app-shell ${collapsed ? "sidebar-collapsed" : ""}`}>
      
      <AnimatePresence>
        {mobileOpen && (
          <motion.div
            className="mobile-overlay"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            style={{ backdropFilter: "blur(6px)", WebkitBackdropFilter: "blur(6px)" }}
            onClick={() => setMobileOpen(false)}
          />
        )}
      </AnimatePresence>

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
                >
                  <span>{groupObj.i18nKey ? t(groupObj.i18nKey, groupObj.group) : groupObj.group}</span>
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
            <>
              <div className="sidebar-user-card">
                <button
                  type="button"
                  className="sidebar-user-profile-btn"
                  onClick={() => {
                    setMobileOpen(false);
                    setShowProfileModal(true);
                  }}
                  title="View and edit profile details"
                >
                  <div className="user-avatar">
                    {isAdmin ? <Shield size={15} /> : <User size={15} />}
                  </div>
                  {!collapsed && (
                    <div className="user-info">
                      <span className="user-name" title={displayName}>{displayName}</span>
                      <span className="user-role">{isAdmin ? "System Administrator" : "Clinical Prescriber"}</span>
                    </div>
                  )}
                </button>
                <button className="user-logout-btn" onClick={endSession} title="Sign Out" aria-label="Sign Out">
                  <LogOut size={15} />
                </button>
              </div>
              <button
                type="button"
                className="mobile-drawer-logout-btn"
                onClick={() => {
                  setMobileOpen(false);
                  endSession();
                }}
              >
                <LogOut size={16} />
                <span>Logout</span>
              </button>
            </>
          ) : (
            <button className="sidebar-login-btn" onClick={() => navigate("/login")}>
              <LogIn size={15} />
              {!collapsed && <span>Clinician Sign In</span>}
            </button>
          )}
        </div>
      </aside>

      <div className="app-main-wrap">
        
        <header className="app-top-header apple-glass">
          <div className="header-left">
            <button
              className="mobile-menu-trigger touch-target"
              onClick={() => setMobileOpen(true)}
              aria-label={t("app.openMenu")}
            >
              <Menu size={20} />
            </button>

            <div className="header-breadcrumbs">
              <span className="breadcrumb-hospital">{user?.organization_name || user?.clinical_center || "Clinical Decision Support"}</span>
              <span className="breadcrumb-sep">/</span>
              <span className="breadcrumb-active">{getBreadcrumbTitle()}</span>
            </div>
          </div>

          {isAuthenticated && (
            <form className="header-global-search" onSubmit={handleGlobalSearchSubmit} role="search" aria-label="Quick drug or gene lookup">
              <Search size={15} className="header-search-icon" aria-hidden="true" />
              <input
                type="search"
                value={globalSearch}
                onChange={(e) => setGlobalSearch(e.target.value)}
                placeholder={t("app.searchPlaceholder")}
                aria-label="Search drug or gene"
              />
            </form>
          )}

          <div className="header-right">
            {isAuthenticated && (
              <button
                type="button"
                className="cmdk-trigger-btn"
                onClick={() => setCmdkOpen(true)}
                aria-label="Open quick command search"
              >
                <Search size={14} strokeWidth={1.6} aria-hidden="true" />
                <span>Search…</span>
                <span className="cmdk-kbd">⌘K</span>
              </button>
            )}
            <button
              type="button"
              className="theme-toggle-btn"
              onClick={() => setTheme((prev) => (prev === "dark" ? "light" : "dark"))}
              aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
              title={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
            >
              {theme === "dark" ? <Sun size={16} strokeWidth={1.6} /> : <Moon size={16} strokeWidth={1.6} />}
            </button>
            {isAuthenticated ? (
              <>
                <div className="header-account-wrap" ref={accountMenuRef}>
                  <button
                    type="button"
                    className="header-profile-btn"
                    onClick={() => setAccountMenuOpen((open) => !open)}
                    title="Account menu"
                    aria-label="Open account menu"
                    aria-expanded={accountMenuOpen}
                    aria-haspopup="menu"
                  >
                    <div className={`header-profile-avatar ${isAdmin ? "is-admin" : "is-user"}`}>
                      {user?.clinical_center_logo ? (
                        <img src={user.clinical_center_logo} alt="Logo" className="header-profile-logo" />
                      ) : isAdmin ? (
                        <Shield size={15} color="#059669" />
                      ) : (
                        <User size={15} color="#4F46E5" />
                      )}
                    </div>
                    <div className="header-profile-meta">
                      <span className="header-profile-name">{displayName}</span>
                      <span className="header-profile-role">
                        {user?.clinical_center || (isAdmin ? "Administrator" : "View Profile")}
                      </span>
                    </div>
                  </button>

                  {accountMenuOpen && (
                    <div className="header-account-popover" role="menu" aria-label="Account options">
                      <div className="header-account-popover-head">
                        <div className="header-account-popover-name">{displayName}</div>
                        <div className="header-account-popover-role">
                          {isAdmin ? "System Administrator" : (user?.clinical_center || "Clinical Prescriber")}
                        </div>
                      </div>
                      <button
                        type="button"
                        role="menuitem"
                        className="header-account-popover-item"
                        onClick={() => {
                          setAccountMenuOpen(false);
                          setShowProfileModal(true);
                        }}
                      >
                        <SettingsIcon size={15} />
                        <span>Profile Settings</span>
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        className="header-account-popover-item is-danger"
                        onClick={() => {
                          setAccountMenuOpen(false);
                          endSession();
                        }}
                      >
                        <LogOut size={15} />
                        <span>Logout</span>
                      </button>
                    </div>
                  )}
                </div>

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
      <CommandPalette isOpen={cmdkOpen} onClose={() => setCmdkOpen(false)} />
    </div>
  );
}
