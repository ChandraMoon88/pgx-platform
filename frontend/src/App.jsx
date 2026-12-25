import React, { Suspense, lazy } from "react";
import { Routes, Route, Navigate } from "react-router-dom";

import { MotionConfig } from "motion/react";
import { AuthProvider, useAuth } from "./context/AuthContext";
import { ConfigProvider } from "./context/ConfigContext";
import { MedicationProvider } from "./context/MedicationContext";
import { ToastProvider } from "./context/ToastContext";
import { PatientProvider } from "./context/PatientContext";
import { t } from "./i18n";

import ErrorBoundary from "./components/ErrorBoundary";
import Layout from "./Layout/Layout";
import Home from "./Home/Home";
import Login from "./Home/Login";
import Signup from "./Home/Signup";
import RequireAuth from "./Registration/RequireAuth";
import PatientRegistration from "./Registration/PatientRegistration";

const Workspace = lazy(() => import("./Workspace/Workspace"));
const PharmacoPage = lazy(() => import("./Pharmaco/PharmacoPage"));
const UserResultsDashboard = lazy(() => import("./Dashboard/UserResultsDashboard"));
const FindDrugsPage = lazy(() => import("./DrugInfo/FindDrugsPage"));
const DrugResultsPage = lazy(() => import("./DrugInfo/DrugResultsPage"));
const ClinicalCDSPage = lazy(() => import("./ClinicalCDS/ClinicalCDSPage"));
const PgxMonographsPage = lazy(() => import("./Pharmaco/PgxMonographsPage"));
const DrugToGeneReport = lazy(() => import("./Pharmaco/components/DrugToGeneReport"));
const TranslationalResearchSuite = lazy(() => import("./TranslationalResearch/TranslationalResearchSuite"));

const UserAccessManagement = lazy(() => import("./Admin/UserAccessManagement"));
const AdminOverview = lazy(() => import("./Admin/AdminOverview"));
const UploadHistory = lazy(() => import("./Admin/UploadHistory"));
const AuditLog = lazy(() => import("./Admin/AuditLog"));
const Settings = lazy(() => import("./Admin/Settings"));
const KnowledgeBaseAdmin = lazy(() => import("./Admin/KnowledgeBaseAdmin"));
const ReportVerificationPage = lazy(() => import("./ClinicalCDS/ReportVerificationPage"));
const SupportComplaints = lazy(() => import("./Support/SupportComplaints"));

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

function RouteFallback() {
  return (
    <div role="status" aria-live="polite" style={{ padding: "2rem", textAlign: "center", color: "var(--text-tertiary)" }}>
      {t("app.loadingModule")}
    </div>
  );
}

function App() {
  return (
    <MotionConfig reducedMotion="user">
      <ErrorBoundary>
        <ConfigProvider>
          <AuthProvider>
            <ToastProvider>
              <PatientProvider>
                <MedicationProvider>
                  <Suspense fallback={<RouteFallback />}>
                    <Routes>
              
              <Route path="/login" element={<Login />} />
              <Route path="/signup" element={<Signup />} />

              <Route path="/verify" element={<ReportVerificationPage />} />
              <Route path="/verify/:token" element={<ReportVerificationPage />} />

              <Route element={<Layout />}>
                <Route path="/" element={<RootRoute />} />
                <Route path="/dashboard" element={<RequireAuth moduleKey="dashboard"><UserResultsDashboard /></RequireAuth>} />
                <Route path="/register" element={<RequireAuth moduleKey="demographics"><PatientRegistration /></RequireAuth>} />
                <Route path="/patient-demographics" element={<Navigate to="/register" replace />} />

                <Route path="/workspace" element={<RequireAuth moduleKey="prescription"><Workspace /></RequireAuth>} />
                <Route path="/pgx-monographs" element={<RequireAuth moduleKey="drug_to_gene"><PgxMonographsPage /></RequireAuth>} />
                <Route path="/drug-to-gene-report" element={<RequireAuth moduleKey="drug_to_gene"><DrugToGeneReport /></RequireAuth>} />
                <Route path="/drug-gene-report" element={<Navigate to="/drug-to-gene-report" replace />} />
                <Route path="/clinical-cds" element={<RequireAuth moduleKey="clinical_cds"><ClinicalCDSPage /></RequireAuth>} />
                <Route path="/pgx-report" element={<RequireAuth moduleKey="gene_to_drug"><PharmacoPage /></RequireAuth>} />
                <Route path="/find-drugs" element={<RequireAuth moduleKey="prescription"><FindDrugsPage /></RequireAuth>} />
                <Route path="/results" element={<RequireAuth moduleKey="prescription"><DrugResultsPage /></RequireAuth>} />
                <Route path="/support" element={<RequireAuth moduleKey="support"><SupportComplaints /></RequireAuth>} />
                <Route path="/translational-research" element={<RequireAuth moduleKey="translational_research"><TranslationalResearchSuite /></RequireAuth>} />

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
              </Suspense>
          </MedicationProvider>
        </PatientProvider>
      </ToastProvider>
        </AuthProvider>
        </ConfigProvider>
      </ErrorBoundary>
    </MotionConfig>
  );
}

export default App;
