import React from "react";
import { Navigate, Outlet, useLocation } from "react-router-dom";
import { usePatient } from "../context/PatientContext";

export default function RequirePatient() {
  const { isRegistered } = usePatient();
  const location = useLocation();

  if (!isRegistered) {
    return <Navigate to="/register" state={{ from: location }} replace />;
  }

  return <Outlet />;
}
