import { useSelector } from 'react-redux';
import { Navigate, Outlet, useLocation } from 'react-router';
import { SessionStatus } from '../features/auth/SessionStatus.jsx';
import { fullPath } from './paths.js';

// Route guards only decide what to show. The API checks every request itself.
// `pending` replaces the page while the login is being checked or could not be checked.
export function RequireAuth({ pending = <SessionStatus /> }) {
  const { status, endedBy } = useSelector((state) => state.auth);
  const location = useLocation();

  if (status === 'loggedIn') return <Outlet />;
  if (status !== 'guest') return pending;
  // After a logout the next person to log in should not land on the previous user's page.
  const from = endedBy === 'logout' ? undefined : fullPath(location);
  return <Navigate to="/login" replace state={{ from }} />;
}
