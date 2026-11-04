import React from "react";
import { Routes, Route, Navigate } from "react-router-dom";

import { AuthProvider } from "./context/AuthContext";
import { MedicationProvider } from "./context/MedicationContext";
import { ToastProvider } from "./context/ToastContext";
import { PatientProvider } from "./context/PatientContext";

import Layout from "./Layout/Layout";
import Home from "./Home/Home";
import Login from "./Home/Login";
import Signup from "./Home/Signup";
import Workspace from "./Workspace/Workspace";
import PharmacoPage from "./Pharmaco/PharmacoPage";
import UserResultsDashboard from "./Dashboard/UserResultsDashboard";
import FindDrugsPage from "./DrugInfo/FindDrugsPage";
import DrugResultsPage from "./DrugInfo/DrugResultsPage";
import PatientRegistration from "./Registration/PatientRegistration";
import RequireAuth from "./Registration/RequireAuth";
import ClinicalCDSPage from "./ClinicalCDS/ClinicalCDSPage";
import PgxMonographsPage from "./Pharmaco/PgxMonographsPage";
import DrugToGeneReport from "./Pharmaco/components/DrugToGeneReport";
import ReportCenter from "./Reports/components/ReportCenter";
import UserAccessManagement from "./Admin/UserAccessManagement";
import AdminOverview from "./Admin/AdminOverview";
import UploadHistory from "./Admin/UploadHistory";
import AuditLog from "./Admin/AuditLog";
import Settings from "./Admin/Settings";
import KnowledgeBaseAdmin from "./Admin/KnowledgeBaseAdmin";
import ReportVerificationPage from "./ClinicalCDS/ReportVerificationPage";
import SupportComplaints from "./Support/SupportComplaints";

import { useAuth } from "./context/AuthContext";

const LEGACY_REDIRECTS = {
  "/home": "/",
  "/cds": "/clinical-cds",
  "/pharmaspec": "/clinical-cds",
  "/dashboard": "/clinical-cds",
  "/monographs": "/pgx-monographs",
  "/prescription": "/workspace?tab=meds",
  "/drug-interaction": "/workspace?tab=interactions",
  "/drug-drug": "/workspace?tab=interactions",
  "/chronic": "/workspace?tab=interactions",
  "/current": "/workspace?tab=interactions",
  "/drug-food": "/workspace?tab=food",
  "/food-before-medication": "/workspace?tab=food",
  "/dietary-suggestions": "/workspace?tab=food",
  "/symptoms": "/workspace?tab=adr",
  "/adr": "/workspace?tab=adr",
  "/adr-checker": "/workspace?tab=adr",
  "/drug-info": "/find-drugs",
  "/pharmaco": "/pgx-report",
};

function RootRoute() {
  const { isAuthenticated, isAdmin } = useAuth();
  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }
  if (isAdmin) {
    return <Home />;
  }
  return <Navigate to="/pgx-report" replace />;
}

function App() {
  return (
    <AuthProvider>
      <ToastProvider>
        <PatientProvider>
          <MedicationProvider>
            <Routes>
              {/* Standalone Authentication Pages (ZERO SIDEBAR) */}
              <Route path="/login" element={<Login />} />
              <Route path="/signup" element={<Signup />} />

              {/* Public Report Verification (ZERO SIDEBAR) */}
              <Route path="/verify" element={<ReportVerificationPage />} />
              <Route path="/verify/:token" element={<ReportVerificationPage />} />

              {/* Main Clinical Application Shell (With Sidebar & Top Bar) */}
              <Route element={<Layout />}>
                <Route path="/" element={<RootRoute />} />
                <Route path="/dashboard" element={<RequireAuth moduleKey="dashboard"><UserResultsDashboard /></RequireAuth>} />
                <Route path="/register" element={<RequireAuth moduleKey="demographics"><PatientRegistration /></RequireAuth>} />

                {/* Protected Features: Requires Login and Module Authorization */}
                <Route path="/workspace" element={<RequireAuth moduleKey="prescription"><Workspace /></RequireAuth>} />
                <Route path="/pgx-monographs" element={<RequireAuth moduleKey="drug_to_gene"><PgxMonographsPage /></RequireAuth>} />
                <Route path="/drug-to-gene-report" element={<RequireAuth moduleKey="drug_to_gene"><DrugToGeneReport /></RequireAuth>} />
                <Route path="/reports" element={<RequireAuth moduleKey="reports"><ReportCenter /></RequireAuth>} />
                <Route path="/reports/view/:id" element={<RequireAuth moduleKey="reports"><ReportCenter /></RequireAuth>} />
                <Route path="/drug-gene-report" element={<Navigate to="/drug-to-gene-report" replace />} />
                <Route path="/clinical-cds" element={<RequireAuth moduleKey="clinical_cds"><ClinicalCDSPage /></RequireAuth>} />
                <Route path="/pgx-report" element={<RequireAuth moduleKey="gene_to_drug"><PharmacoPage /></RequireAuth>} />
                <Route path="/find-drugs" element={<RequireAuth moduleKey="prescription"><FindDrugsPage /></RequireAuth>} />
                <Route path="/results" element={<RequireAuth moduleKey="prescription"><DrugResultsPage /></RequireAuth>} />
                <Route path="/support" element={<RequireAuth moduleKey="support"><SupportComplaints /></RequireAuth>} />

                {/* Administration: Unlocked exclusively for role === 'admin' */}
                <Route path="/admin" element={<RequireAuth adminOnly><AdminOverview /></RequireAuth>} />
                <Route path="/admin/users" element={<RequireAuth adminOnly><UserAccessManagement /></RequireAuth>} />
                <Route path="/admin/uploads" element={<RequireAuth adminOnly><UploadHistory /></RequireAuth>} />
                <Route path="/admin/audit" element={<RequireAuth adminOnly><AuditLog /></RequireAuth>} />
                <Route path="/admin/settings" element={<RequireAuth adminOnly><Settings /></RequireAuth>} />
                <Route path="/admin/kba" element={<RequireAuth adminOnly><KnowledgeBaseAdmin /></RequireAuth>} />

                {Object.entries(LEGACY_REDIRECTS).map(([from, to]) => (
                  <Route key={from} path={from} element={<Navigate to={to} replace />} />
                ))}

                <Route path="*" element={<Navigate to="/" replace />} />
              </Route>
            </Routes>
          </MedicationProvider>
        </PatientProvider>
      </ToastProvider>
    </AuthProvider>
  );
}

export default App;
