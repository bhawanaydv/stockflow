import { useSelector } from 'react-redux';
import { Navigate, Outlet, useLocation } from 'react-router';
import { SessionStatus } from '../features/auth/SessionStatus.jsx';
import { landingPath } from './paths.js';

// For login and register. It also moves the user on as soon as they are logged in.
export function GuestOnly() {
  const { status, user } = useSelector((state) => state.auth);
  const { state } = useLocation();

  if (status === 'loggedIn') return <Navigate to={landingPath(user, state?.from)} replace />;
  return status === 'guest' ? <Outlet /> : <SessionStatus />;
}
