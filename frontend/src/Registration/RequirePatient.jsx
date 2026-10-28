import React from "react";
import { Navigate, Outlet, useLocation } from "react-router-dom";
import { usePatient } from "../context/PatientContext";

/**
 * Wraps every module route (workspace, PGx report, etc.). If no patient or
 * hospital registration has happened yet this session, redirects to
 * /register and remembers where the user was headed so registration can
 * send them straight there afterward instead of dumping them on a generic
 * landing page.
 */
export default function RequirePatient() {
  const { isRegistered } = usePatient();
  const location = useLocation();

  if (!isRegistered) {
    return <Navigate to="/register" state={{ from: location }} replace />;
  }

  return <Outlet />;
}
