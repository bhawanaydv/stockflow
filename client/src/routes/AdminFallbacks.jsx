import { useSelector } from 'react-redux';
import { SessionStatus } from '../features/auth/SessionStatus.jsx';
import { CustomerLayout } from '../layouts/CustomerLayout.jsx';
import { ForbiddenPage } from '../pages/ForbiddenPage.jsx';

// What /admin shows to people who are not let in. They get the public header,
// never the admin layout with its menu.

export function AdminDenied() {
  return <CustomerLayout><ForbiddenPage /></CustomerLayout>;
}

export function AdminSessionStatus() {
  const failed = useSelector((state) => state.auth.status === 'error');
  // No header while loading: for staff it would flash before the admin layout appears.
  if (!failed) return <div className="p-6"><SessionStatus /></div>;
  return <CustomerLayout><SessionStatus /></CustomerLayout>;
}
