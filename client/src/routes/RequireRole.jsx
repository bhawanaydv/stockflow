import { useSelector } from 'react-redux';
import { Outlet } from 'react-router';
import { ForbiddenPage } from '../pages/ForbiddenPage.jsx';

// Use inside RequireAuth. Without a list of roles nobody gets in.
export function RequireRole({ roles, denied = <ForbiddenPage /> }) {
  const role = useSelector((state) => state.auth.user?.role);
  return roles?.includes(role) ? <Outlet /> : denied;
}
