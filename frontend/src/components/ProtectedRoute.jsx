import { Navigate } from "react-router-dom";
import { useAuth } from "@/context/AuthContext";

const roleHome = {
  admin: "/admin",
  vendor: "/vendor",
  customer: "/",
};

export default function ProtectedRoute({ allowedRoles, requireGuest = false, children }) {
  const { user, loading } = useAuth();

  if (loading) return <div className="p-8 text-center">Loading...</div>;

  if (requireGuest) {
    if (user) return <Navigate to={roleHome[user.role] || "/"} replace />;
    return children;
  }

  if (!user) return <Navigate to="/login" replace />;
  if (allowedRoles && !allowedRoles.includes(user.role)) {
    return <Navigate to={roleHome[user.role] || "/"} replace />;
  }

  return children;
}
