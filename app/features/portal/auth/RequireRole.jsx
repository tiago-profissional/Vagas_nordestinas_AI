import { Navigate } from "../shared/navigation/router";

export default function RequireRole({ user, roles, children }) {
  if (!user) {
    return <Navigate to="/login" replace />;
  }

  if (!roles.includes(user.role)) {
    return <Navigate to="/profile" replace />;
  }

  return children ?? null;
}


 