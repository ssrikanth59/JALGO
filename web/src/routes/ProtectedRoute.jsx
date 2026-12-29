import React from "react";
import { Navigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";

export function ProtectedRoute({ children, allow = [] }) {
  const { user, loading, dashboardRouteForUser } = useAuth();
  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-water-mesh">
        <div className="glass-panel rounded-2xl px-6 py-4 text-sm font-medium text-[#082E59] dark:text-sky-200">
          Loading JalGo workspace...
        </div>
      </div>
    );
  }
  if (!user) return <Navigate to="/login" replace />;
  if (allow.length > 0) {
    const roles = user.roles || [];
    const ok = allow.some((r) => roles.includes(r)) ||
      (allow.includes("SHOP") && (roles.some((r) => r.startsWith("SHOP_")) || user.shop_id)) ||
      (allow.includes("DRIVER") && (roles.includes("DELIVERY_PARTNER") || user.driver_id)) ||
      (allow.includes("ADMIN") && roles.some((r) => r.includes("ADMIN")));
    if (!ok) return <Navigate to={dashboardRouteForUser(user)} replace />;
  }
  return children;
}
