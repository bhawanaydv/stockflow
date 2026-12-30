import { useSelector } from 'react-redux';
import { Link } from 'react-router';
import { isStaff, ROLE_LABELS } from '../features/auth/roles.js';

export function ForbiddenPage() {
  const user = useSelector((state) => state.auth.user);
  return (
    <>
      <h1 className="text-2xl font-bold text-slate-900">Access denied</h1>
      <p className="mt-2 text-slate-600">
        You are logged in as {ROLE_LABELS[user.role]}, and this role cannot open this page.
        To use another account, log out first.
      </p>
      <div className="mt-6 flex flex-wrap items-center gap-4">
        {/* Only staff learn about the dashboard; every staff role may open it. */}
        <Link
          to={isStaff(user) ? '/admin' : '/'}
          className="rounded-md bg-brand-700 px-4 py-2 font-medium text-white hover:bg-brand-600"
        >
          {isStaff(user) ? 'Go to dashboard' : 'Go to home'}
        </Link>
        <Link to="/account" className="font-medium text-brand-700 underline">My account</Link>
      </div>
    </>
  );
}
