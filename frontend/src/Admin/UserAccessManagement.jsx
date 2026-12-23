import React, { useCallback, useEffect, useState } from "react";
import {
  Users,
  Shield,
  ShieldCheck,
  Check,
  X,
  Search,
  RefreshCw,
  Save,
  CheckCircle2,
  AlertCircle,
  Lock,
  Unlock,
  Sliders,
  Mail,
  Phone,
  MapPin,
  Layers,
  UserCheck,
  Plus,
  Globe,
} from "lucide-react";
import { apiFetch } from "../api";
import { useAuth } from "../context/AuthContext";
import {
  PLATFORM_MODULES as ALL_PLATFORM_MODULES,
  DEFAULT_USER_MODULES,
} from "../data/platformModules";
import {
  formatDisplayDate,
  normalizePersonName,
  parseLocaleDecimal,
  validateEmail,
  validateName,
  validateNumeric,
} from "../utils/validators";
import "./UserAccessManagement.css";

export { ALL_PLATFORM_MODULES };

export default function UserAccessManagement() {
  const { user: currentAdmin, token, updateUserPermissions } = useAuth();

  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedUser, setSelectedUser] = useState(null);
  const [workingPermissions, setWorkingPermissions] = useState([]);
  const [savingUserId, setSavingUserId] = useState(null);
  const [saveSuccessMsg, setSaveSuccessMsg] = useState("");
  const [showCreateUser, setShowCreateUser] = useState(false);
  const [createUserError, setCreateUserError] = useState("");
  const [newUser, setNewUser] = useState({ name: "", email: "", password: "", role: "user", analysis_limit: 5 });
  const [systemDefaults, setSystemDefaults] = useState([...DEFAULT_USER_MODULES]);
  const [savingDefaults, setSavingDefaults] = useState(false);
  const [defaultsSuccessMsg, setDefaultsSuccessMsg] = useState("");

  const fetchSystemDefaults = useCallback(async () => {
    try {
      const res = await apiFetch("/api/admin/system/default-modules", {}, token);
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.default_modules) && data.default_modules.length > 0) {
          setSystemDefaults(data.default_modules);
        }
      }
    } catch (err) {
      void err;
    }
  }, [token]);

  const fetchUsers = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await apiFetch("/api/admin/users", {}, token);
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.detail || "Failed to load users list.");
      }
      const loadedUsers = data.users || [];
      setUsers(loadedUsers);
      if (loadedUsers.length > 0) {
        setSelectedUser((prevSelected) => {
          const refreshed = prevSelected
            ? loadedUsers.find((u) => u.id === prevSelected.id)
            : null;
          const target = refreshed || loadedUsers.find((u) => u.role !== "admin") || loadedUsers[0];
          setWorkingPermissions(target.allowed_modules || [...DEFAULT_USER_MODULES]);
          return target;
        });
      }
    } catch (err) {
      setError(err.message || "Could not retrieve users from database.");
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    if (!token) return;
    fetchUsers();
    fetchSystemDefaults();
  }, [token, fetchUsers, fetchSystemDefaults]);

  const handleSelectUser = (u) => {
    setSelectedUser(u);
    setWorkingPermissions(Array.isArray(u.allowed_modules) ? [...u.allowed_modules] : []);
    setSaveSuccessMsg("");
  };

  const handleToggleModule = (moduleKey) => {
    if (selectedUser?.role === "admin") {
      return; 
    }

    setWorkingPermissions((prev) => {
      if (prev.includes(moduleKey)) {
        return prev.filter((k) => k !== moduleKey);
      } else {
        return [...prev, moduleKey];
      }
    });
  };

  const handleToggleSystemDefault = (key) => {
    setSystemDefaults((prev) => {
      if (prev.includes(key)) {
        if (prev.length === 1) return prev;
        return prev.filter((k) => k !== key);
      } else {
        return [...prev, key];
      }
    });
  };

  const handleSaveSystemDefaultsOnly = async () => {
    setSavingDefaults(true);
    setDefaultsSuccessMsg("");
    setError("");
    try {
      const res = await apiFetch("/api/admin/system/default-modules", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          default_modules: systemDefaults,
          apply_to_existing_users: false,
        }),
      }, token);
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Failed to update system defaults.");
      setDefaultsSuccessMsg("System default modules saved for future registrations.");
      setTimeout(() => setDefaultsSuccessMsg(""), 4000);
    } catch (err) {
      setError(err.message || "Failed to save system defaults.");
    } finally {
      setSavingDefaults(false);
    }
  };

  const handleApplyDefaultsToAllUsers = async () => {
    if (!window.confirm(`Apply these ${systemDefaults.length} default sections to ALL users at once? All non-admin user accounts will be updated to receive these default sections.`)) {
      return;
    }
    setSavingDefaults(true);
    setDefaultsSuccessMsg("");
    setError("");
    try {
      const res = await apiFetch("/api/admin/system/default-modules", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          default_modules: systemDefaults,
          apply_to_existing_users: true,
        }),
      }, token);
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Failed to update default sections across users.");
      setDefaultsSuccessMsg(data.message || "Default sections successfully updated for all users once.");
      setTimeout(() => setDefaultsSuccessMsg(""), 5000);
      await fetchUsers();
      if (selectedUser && selectedUser.role !== "admin") {
        setWorkingPermissions([...systemDefaults]);
      }
    } catch (err) {
      setError(err.message || "Failed to apply defaults to all users.");
    } finally {
      setSavingDefaults(false);
    }
  };

  const handleGrantStandardOnly = () => {
    setWorkingPermissions([...systemDefaults]);
  };

  const handleGrantAllModules = () => {
    setWorkingPermissions(ALL_PLATFORM_MODULES.map((m) => m.key));
  };

  const handleSavePermissions = async () => {
    if (!selectedUser) return;
    setSavingUserId(selectedUser.id);
    setSaveSuccessMsg("");
    setError("");

    try {
      await updateUserPermissions(selectedUser.id, workingPermissions);
      setUsers((prev) =>
        prev.map((u) => (u.id === selectedUser.id ? { ...u, allowed_modules: workingPermissions } : u))
      );
      setSelectedUser((prev) => ({ ...prev, allowed_modules: workingPermissions }));
      setSaveSuccessMsg(`Access permissions saved for ${selectedUser.name || selectedUser.email}.`);
      setTimeout(() => setSaveSuccessMsg(""), 4000);
    } catch (err) {
      setError(err.message || "Failed to update permissions.");
    } finally {
      setSavingUserId(null);
    }
  };

  const handleResetQuota = async (userId) => {
    try {
      const res = await apiFetch(`/api/admin/users/${userId}/reset-quota`, {
        method: "POST",
      }, token);
      if (res.ok) {
        setUsers((prev) =>
          prev.map((u) => (u.id === userId ? { ...u, analysis_count: 0 } : u))
        );
        if (selectedUser?.id === userId) {
          setSelectedUser((prev) => ({ ...prev, analysis_count: 0 }));
        }
        setSaveSuccessMsg("Report quota has been reset to 0 (5 reports available).");
        setTimeout(() => setSaveSuccessMsg(""), 4000);
      }
    } catch {
      setError("Failed to reset quota.");
    }
  };

  const handleCreateUser = async (event) => {
    event.preventDefault();
    setError("");
    setCreateUserError("");

    const nameErr = validateName(newUser.name, "User Name");
    if (nameErr) {
      setCreateUserError(nameErr);
      return;
    }
    const emailErr = validateEmail(newUser.email, { required: true });
    if (emailErr) {
      setCreateUserError(emailErr);
      return;
    }
    if (!newUser.password || newUser.password.length < 4) {
      setCreateUserError("Password must be at least 4 characters long.");
      return;
    }
    const limitErr = validateNumeric(newUser.analysis_limit, "Analysis limit", {
      min: 0,
      max: 10000,
      required: true,
      allowDecimal: false,
    });
    if (limitErr) {
      setCreateUserError(limitErr);
      return;
    }

    try {
      const response = await apiFetch("/api/admin/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...newUser,
          name: normalizePersonName(newUser.name),
          email: newUser.email.trim().normalize("NFC"),
          analysis_limit: parseLocaleDecimal(newUser.analysis_limit),
        }),
      }, token);
      const data = await response.json();
      if (!response.ok) throw new Error(data.detail || "Unable to create user.");
      setShowCreateUser(false);
      setCreateUserError("");
      setNewUser({ name: "", email: "", password: "", role: "user", analysis_limit: 5 });
      await fetchUsers();
    } catch (err) {
      setCreateUserError(err.message);
      setError(err.message);
    }
  };

  const updateSelectedUser = async (path, options, success) => {
    if (!selectedUser) return;
    const endpoint = path
      ? `/api/admin/users/${selectedUser.id}/${path}`
      : `/api/admin/users/${selectedUser.id}`;
    const response = await apiFetch(endpoint, options, token);
    const data = await response.json();
    if (!response.ok) throw new Error(data.detail || "Unable to update user.");
    setSaveSuccessMsg(success);
    await fetchUsers();
  };

  const handleToggleStatus = async () => {
    if (!window.confirm(`${selectedUser.is_active === false ? "Activate" : "Deactivate"} this user?`)) return;
    try {
      await updateSelectedUser("status", {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ is_active: selectedUser.is_active === false }),
      }, "User status updated.");
    } catch (err) { setError(err.message); }
  };

  const handleToggleRole = async () => {
    const role = selectedUser.role === "admin" ? "user" : "admin";
    if (!window.confirm(`Change this user's role to ${role}?`)) return;
    try {
      await updateSelectedUser("role", {
        method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ role }),
      }, "User role updated.");
    } catch (err) { setError(err.message); }
  };

  const handleDeleteUser = async () => {
    if (!window.confirm("Delete this user permanently?")) return;
    try {
      await updateSelectedUser("", { method: "DELETE" }, "User deleted.");
      setSelectedUser(null);
    } catch (err) { setError(err.message); }
  };

  const filteredUsers = users.filter((u) => {
    const q = searchQuery.toLowerCase();
    const nameMatch = (u.name || "").toLowerCase().includes(q);
    const emailMatch = (u.email || "").toLowerCase().includes(q);
    const mobileMatch = (u.mobile || "").toLowerCase().includes(q);
    return nameMatch || emailMatch || mobileMatch;
  });

  return (
    <div className="uam-page-container">
      <div className="uam-header-card">
        <div className="uam-header-left">
          <div className="uam-header-icon-box">
            <ShieldCheck size={28} className="uam-header-icon" />
          </div>
          <div>
            <div className="uam-header-badge">Governance & Security Control</div>
            <h1 className="uam-title">User Role & Module Access Rights</h1>
            <p className="uam-subtitle">
              Manage clinical user authorization. Newly registered users are strictly restricted to
              <strong> Clinical Dashboard</strong>, <strong>Patient Demographics</strong>, <strong>Gene-to-Drug Analyzer</strong>, and <strong>Compliance Desk</strong> by default.
              Grant additional clinical modules below or update default sections for all users at once.
            </p>
          </div>
        </div>

        <div className="uam-header-actions">
          <button className="uam-refresh-btn" onClick={() => { setCreateUserError(""); setShowCreateUser(true); }}>
            <Plus size={15} /> <span>Create User</span>
          </button>
          <button className="uam-refresh-btn" onClick={fetchUsers} disabled={loading}>
            <RefreshCw size={15} className={loading ? "spin" : ""} />
            <span>Refresh Users</span>
          </button>
        </div>
      </div>

      <div className="uam-defaults-card" style={{
        background: "#ffffff",
        border: "1px solid #cbd5e1",
        borderRadius: "12px",
        padding: "20px 24px",
        boxShadow: "0 1px 3px rgba(0,0,0,0.04)"
      }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "16px", flexWrap: "wrap", marginBottom: "16px" }}>
          <div>
            <div style={{ display: "inline-flex", alignItems: "center", gap: "6px", background: "#ecfdf5", color: "#047857", fontSize: "11px", fontWeight: 700, padding: "3px 8px", borderRadius: "4px", textTransform: "uppercase", marginBottom: "6px", border: "1px solid #a7f3d0" }}>
              <Globe size={12} />
              <span>Platform-Wide Default Modules Configuration</span>
            </div>
            <h2 style={{ fontSize: "18px", fontWeight: 700, color: "#0f172a", margin: "0 0 6px" }}>
              User Side Default Sections & Global Rollout
            </h2>
            <p style={{ fontSize: "13px", color: "#475569", margin: 0, maxWidth: "800px", lineHeight: "1.5" }}>
              Sections granted to any user upon registration or login. By default: <strong>Dashboard</strong>, <strong>Patient Demographics</strong>, <strong>Gene-to-Drug</strong>, and <strong>Compliance & Complaints</strong>. Select default sections below and click <strong>"Apply Default Sections to All Users Once"</strong> to update all user accounts simultaneously.
            </p>
          </div>
          <div style={{ display: "flex", gap: "10px", alignItems: "center", flexWrap: "wrap" }}>
            <button
              type="button"
              onClick={handleSaveSystemDefaultsOnly}
              disabled={savingDefaults}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "6px",
                background: "#f8fafc",
                color: "#334155",
                border: "1px solid #cbd5e1",
                padding: "8px 14px",
                borderRadius: "6px",
                fontSize: "12.5px",
                fontWeight: 600,
                cursor: "pointer"
              }}
            >
              <Save size={14} />
              <span>Save Defaults Only</span>
            </button>
            <button
              type="button"
              onClick={handleApplyDefaultsToAllUsers}
              disabled={savingDefaults}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "6px",
                background: "#059669",
                color: "#ffffff",
                border: "none",
                padding: "8px 16px",
                borderRadius: "6px",
                fontSize: "12.5px",
                fontWeight: 700,
                cursor: "pointer",
                boxShadow: "0 1px 2px rgba(5,150,105,0.2)"
              }}
            >
              <Globe size={14} />
              <span>{savingDefaults ? "Applying to All Users..." : "Apply Default Sections to All Users Once"}</span>
            </button>
          </div>
        </div>

        {defaultsSuccessMsg && (
          <div style={{
            background: "#ecfdf5",
            border: "1px solid #a7f3d0",
            color: "#065f46",
            padding: "8px 14px",
            borderRadius: "6px",
            fontSize: "13px",
            fontWeight: 600,
            marginBottom: "14px",
            display: "flex",
            alignItems: "center",
            gap: "8px"
          }}>
            <CheckCircle2 size={16} />
            <span>{defaultsSuccessMsg}</span>
          </div>
        )}

        <div style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fill, minmax(220px, 1fr))",
          gap: "10px",
          background: "#f8fafc",
          padding: "12px",
          borderRadius: "8px",
          border: "1px solid #e2e8f0"
        }}>
          {ALL_PLATFORM_MODULES.map((mod) => {
            const isDef = systemDefaults.includes(mod.key);
            return (
              <label
                key={mod.key}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "8px",
                  background: isDef ? "#ffffff" : "transparent",
                  border: isDef ? "1.5px solid #059669" : "1px solid #cbd5e1",
                  borderRadius: "6px",
                  padding: "8px 10px",
                  cursor: "pointer",
                  fontSize: "12.5px",
                  fontWeight: isDef ? 600 : 400,
                  color: isDef ? "#0f172a" : "#64748b"
                }}
              >
                <input
                  type="checkbox"
                  checked={isDef}
                  onChange={() => handleToggleSystemDefault(mod.key)}
                  style={{ accentColor: "#059669" }}
                />
                <span>{mod.label}</span>
              </label>
            );
          })}
        </div>
      </div>

      {saveSuccessMsg && (
        <div className="uam-toast-success" role="status" aria-live="polite">
          <CheckCircle2 size={18} aria-hidden="true" />
          <span>{saveSuccessMsg}</span>
        </div>
      )}

      {error && (
        <div className="uam-toast-error" role="alert" aria-live="assertive">
          <AlertCircle size={18} aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      <div className="uam-split-grid">
        <div className="uam-user-list-card">
          <div className="uam-card-header">
            <div className="uam-card-title-group">
              <Users size={18} color="#059669" />
              <h3>Clinical User Directory ({users.length})</h3>
            </div>
            <span className="uam-tag-count">{filteredUsers.length} shown</span>
          </div>

          <div className="uam-search-box">
            <Search size={16} className="uam-search-icon" />
            <input
              type="text"
              placeholder="Search by name, email, or phone..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="uam-search-input"
            />
            {searchQuery && (
              <button className="uam-clear-search" onClick={() => setSearchQuery("")}>
                <X size={14} />
              </button>
            )}
          </div>

          {loading ? (
            <div className="uam-loading-state">
              <RefreshCw size={24} className="spin" />
              <p>Loading users from database...</p>
            </div>
          ) : filteredUsers.length === 0 ? (
            <div className="uam-empty-state">
              <p>No registered users found matching "{searchQuery}"</p>
            </div>
          ) : (
            <div className="uam-users-scroll-list">
              {filteredUsers.map((u) => {
                const isSelected = selectedUser?.id === u.id;
                const isAdminUser = u.role === "admin";
                const activeCount = isAdminUser
                  ? ALL_PLATFORM_MODULES.length
                  : Array.isArray(u.allowed_modules)
                  ? u.allowed_modules.length
                  : 2;

                return (
                  <div
                    key={u.id}
                    className={`uam-user-item ${isSelected ? "selected" : ""} ${isAdminUser ? "is-admin" : ""}`}
                    onClick={() => handleSelectUser(u)}
                  >
                    <div className="uam-user-item-top">
                      <div className="uam-avatar-circle">
                        {isAdminUser ? <Shield size={16} color="#059669" /> : <UserCheck size={16} color="#059669" />}
                      </div>
                      <div className="uam-user-item-info">
                        <div className="uam-user-name-row">
                          <span className="uam-user-name">{u.name || "Clinician"}</span>
                          {isAdminUser ? (
                            <span className="uam-role-badge admin">Administrator</span>
                          ) : (
                            <span className="uam-role-badge standard">Standard User</span>
                          )}
                        </div>
                        <div className="uam-user-email">{u.email}</div>
                      </div>
                    </div>

                    <div className="uam-user-meta-footer">
                      <div className="uam-user-modules-count">
                        <Layers size={13} />
                        <span>
                          {isAdminUser ? "All Modules (Unrestricted)" : `${activeCount} / ${ALL_PLATFORM_MODULES.length} Modules Allowed`}
                        </span>
                      </div>
                      {!isAdminUser && (
                        <div style={{
                          fontSize: "0.75rem",
                          fontWeight: 600,
                          color: (u.analysis_count || 0) >= 5 ? "#dc2626" : "#475569",
                          padding: "0.15rem 0.45rem",
                          borderRadius: "4px",
                          background: (u.analysis_count || 0) >= 5 ? "rgba(220, 38, 38, 0.1)" : "#f1f5f9",
                        }}>
                          Reports: {u.analysis_count || 0} / 5
                        </div>
                      )}
                      {u.mobile && (
                        <div className="uam-user-phone">
                          <Phone size={12} />
                          <span>{u.mobile}</span>
                        </div>
                      )}
                      <div className="uam-user-phone">
                        <UserCheck size={12} />
                        <span>Patients: {u.patient_count ?? u.patients?.length ?? 0}</span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="uam-permissions-card">
          {selectedUser ? (
            <>
              <div className="uam-selected-user-header">
                <div className="uam-selected-info-left">
                  <div className="uam-big-avatar">
                    {selectedUser.role === "admin" ? <Shield size={24} /> : <UserCheck size={24} />}
                  </div>
                  <div>
                    <div className="uam-selected-name-row">
                      <h2>{selectedUser.name || "Clinician"}</h2>
                      <span className={`uam-role-chip ${selectedUser.role === "admin" ? "admin" : "standard"}`}>
                        {selectedUser.role === "admin" ? "Platform Administrator" : "Standard Registered Clinician"}
                      </span>
                    </div>
                    <div className="uam-contact-pills-row">
                      <div className="uam-contact-pill">
                        <Mail size={13} />
                        <span>{selectedUser.email}</span>
                      </div>
                      {selectedUser.mobile && (
                        <div className="uam-contact-pill">
                          <Phone size={13} />
                          <span>{selectedUser.mobile}</span>
                        </div>
                      )}
                      {selectedUser.address && (
                        <div className="uam-contact-pill">
                          <MapPin size={13} />
                          <span>{selectedUser.address}</span>
                        </div>
                      )}
                      {selectedUser.role !== "admin" && (
                        <div className="uam-contact-pill" style={{
                          color: (selectedUser.analysis_count || 0) >= 5 ? "#dc2626" : "#16a34a",
                          fontWeight: 600,
                        }}>
                          📊 PGx Reports: {selectedUser.analysis_count || 0} / 5 Used
                        </div>
                      )}
                      <div className="uam-contact-pill">
                        <UserCheck size={13} />
                        <span>Patients: {selectedUser.patient_count ?? selectedUser.patients?.length ?? 0}</span>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="uam-selected-actions">
                  {selectedUser.id !== currentAdmin?.id && (
                    <>
                      <button className="uam-refresh-btn" onClick={handleToggleStatus}>
                        {selectedUser.is_active === false ? "Activate" : "Deactivate"}
                      </button>
                      <button className="uam-refresh-btn" onClick={handleToggleRole}>
                        {selectedUser.role === "admin" ? "Remove Admin" : "Make Admin"}
                      </button>
                      <button className="uam-refresh-btn" style={{ color: "#b91c1c" }} onClick={handleDeleteUser}>
                        Delete User
                      </button>
                    </>
                  )}
                  {selectedUser.role !== "admin" && (
                    <button
                      type="button"
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: "0.4rem",
                        padding: "0.55rem 0.85rem",
                        borderRadius: "8px",
                        fontSize: "0.82rem",
                        fontWeight: 600,
                        border: "1px solid #CBD5E1",
                        background: "#fff",
                        color: "#1e293b",
                        cursor: "pointer",
                      }}
                      onClick={() => handleResetQuota(selectedUser.id)}
                      title="Reset uploaded genotype analysis quota back to 0"
                    >
                      <RefreshCw size={14} />
                      <span>Reset Quota</span>
                    </button>
                  )}
                  {selectedUser.role !== "admin" && (
                    <button
                      className="uam-save-btn"
                      onClick={handleSavePermissions}
                      disabled={savingUserId === selectedUser.id}
                    >
                      <Save size={16} />
                      <span>{savingUserId === selectedUser.id ? "Saving..." : "Save Access Rights"}</span>
                    </button>
                  )}
                </div>
                {showCreateUser && (
                  <div className="uam-modal-backdrop" role="presentation" onClick={() => setShowCreateUser(false)}>
                    <form className="uam-modal" role="dialog" aria-modal="true" aria-labelledby="uam-create-user-title" onSubmit={handleCreateUser} onClick={(event) => event.stopPropagation()} noValidate>
                      <h2 id="uam-create-user-title">Create User</h2>
                      {createUserError && (
                        <div className="uam-toast-error" role="alert" aria-live="assertive" style={{ marginBottom: "10px" }}>
                          <AlertCircle size={16} aria-hidden="true" />
                          <span>{createUserError}</span>
                        </div>
                      )}
                      {["name", "email", "password"].map((field) => (
                        <label key={field} htmlFor={`uam-new-${field}`}>{field[0].toUpperCase() + field.slice(1)}
                          <input
                            id={`uam-new-${field}`}
                            required
                            type={field === "password" ? "password" : field === "email" ? "email" : "text"}
                            value={newUser[field]}
                            onChange={(e) => {
                              const val = e.target.value;
                              setNewUser((prev) => ({ ...prev, [field]: val }));
                              if (createUserError) setCreateUserError("");
                            }}
                          />
                        </label>
                      ))}
                      <label htmlFor="uam-new-role">Role<select id="uam-new-role" value={newUser.role} onChange={(e) => setNewUser((prev) => ({ ...prev, role: e.target.value }))}><option value="user">User</option><option value="admin">Admin</option></select></label>
                      <label htmlFor="uam-new-limit">Analysis Limit<input id="uam-new-limit" required type="number" min="0" max="10000" value={newUser.analysis_limit} onChange={(e) => setNewUser((prev) => ({ ...prev, analysis_limit: e.target.value }))} /></label>
                      <div className="uam-modal-actions"><button type="button" className="uam-refresh-btn" onClick={() => setShowCreateUser(false)}>Cancel</button><button type="submit" className="uam-save-btn">Create User</button></div>
                    </form>
                  </div>
                )}
              </div>

              <div className="uam-patients-panel">
                <div className="uam-patients-panel-header">
                  <div>
                    <h3>Registered Patients</h3>
                    <p>Patient demographics saved under this user account.</p>
                  </div>
                  <span className="uam-tag-count">
                    {selectedUser.patient_count ?? selectedUser.patients?.length ?? 0} recorded
                  </span>
                </div>
                {selectedUser.patients?.length ? (
                  <div className="uam-patients-table-wrap">
                    <table className="uam-patients-table">
                      <thead>
                        <tr>
                          <th>Name</th>
                          <th>Date of birth</th>
                          <th>Age</th>
                          <th>Gender</th>
                          <th>Contact address</th>
                        </tr>
                      </thead>
                      <tbody>
                        {selectedUser.patients.map((patient) => (
                          <tr key={patient.id}>
                            <td><strong>{patient.name || "Unnamed patient"}</strong></td>
                            <td>{formatDisplayDate(patient.dob) || "Not recorded"}</td>
                            <td>{patient.age ?? "Not recorded"}</td>
                            <td>{patient.gender || "Not recorded"}</td>
                            <td>{patient.address || "Not recorded"}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <div className="uam-patients-empty">No patient demographics have been registered for this account.</div>
                )}
              </div>

              {selectedUser.role === "admin" ? (
                <div className="uam-admin-notice-box">
                  <ShieldCheck size={20} color="#059669" />
                  <div>
                    <strong>Full Institutional Administrative Access:</strong> This user has global supervisor
                    permissions. All modules, configuration settings, and audit logs are permanently unlocked.
                  </div>
                </div>
              ) : (
                <div className="uam-control-toolbar">
                  <div className="uam-toolbar-left">
                    <Sliders size={16} color="#059669" />
                    <span className="uam-toolbar-title">Configure Page & Module Visibility</span>
                  </div>
                  <div className="uam-quick-presets">
                    <button
                      type="button"
                      className="uam-preset-btn"
                      onClick={handleGrantStandardOnly}
                      title="Reset this user to platform system defaults"
                    >
                      <Lock size={13} />
                      <span>Reset to System Defaults ({systemDefaults.length})</span>
                    </button>
                    <button
                      type="button"
                      className="uam-preset-btn primary"
                      onClick={handleGrantAllModules}
                      title="Unlock all platform modules for this clinician"
                    >
                      <Unlock size={13} />
                      <span>Grant All Modules ({ALL_PLATFORM_MODULES.length})</span>
                    </button>
                  </div>
                </div>
              )}

              <div className="uam-modules-grid">
                {ALL_PLATFORM_MODULES.map((mod) => {
                  const isChecked =
                    selectedUser.role === "admin" || workingPermissions.includes(mod.key);
                  const isDefault = mod.defaultForNewUsers;
                  const isDisabled = selectedUser.role === "admin";

                  return (
                    <div
                      key={mod.key}
                      className={`uam-module-card ${isChecked ? "active" : "inactive"} ${
                        isDisabled ? "locked-admin" : ""
                      }`}
                      onClick={() => !isDisabled && handleToggleModule(mod.key)}
                    >
                      <div className="uam-mod-card-top">
                        <div className="uam-mod-checkbox-wrap">
                          <input
                            type="checkbox"
                            checked={isChecked}
                            disabled={isDisabled}
                            onChange={() => !isDisabled && handleToggleModule(mod.key)}
                            className="uam-checkbox-input"
                            id={`mod_${mod.key}`}
                          />
                          <label htmlFor={`mod_${mod.key}`} className="uam-checkbox-label">
                            <span className="uam-mod-name">{mod.label}</span>
                          </label>
                        </div>
                        {isDefault && <span className="uam-default-tag">Standard Access</span>}
                      </div>

                      <p className="uam-mod-desc">{mod.description}</p>

                      <div className="uam-mod-footer">
                        <span className="uam-mod-cat">{mod.category}</span>
                        <span className="uam-mod-path">{mod.path}</span>
                      </div>
                    </div>
                  );
                })}
              </div>

              {selectedUser.role !== "admin" && (
                <div className="uam-bottom-save-bar">
                  <div className="uam-status-summary">
                    <span>
                      <strong>{workingPermissions.length}</strong> of {ALL_PLATFORM_MODULES.length} modules granted
                    </span>
                    {workingPermissions.length === 2 && (
                      <span className="uam-status-pill">Strict Default</span>
                    )}
                    {workingPermissions.length === ALL_PLATFORM_MODULES.length && (
                      <span className="uam-status-pill full">Full Access</span>
                    )}
                  </div>
                  <button
                    className="uam-save-btn"
                    onClick={handleSavePermissions}
                    disabled={savingUserId === selectedUser.id}
                  >
                    <Save size={16} />
                    <span>{savingUserId === selectedUser.id ? "Saving to Database..." : "Save Access Rights"}</span>
                  </button>
                </div>
              )}
            </>
          ) : (
            <div className="uam-no-selection">
              <Users size={48} color="#94a3b8" />
              <h3>Select a user to inspect and configure access rights</h3>
              <p>Choose a clinician from the directory on the left to edit their allowed modules.</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
