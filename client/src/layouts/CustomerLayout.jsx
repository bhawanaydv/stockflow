import { useSelector } from 'react-redux';
import { Link, Outlet } from 'react-router';
import { LogoutButton } from '../features/auth/LogoutButton.jsx';
import { isStaff } from '../features/auth/roles.js';

const linkClass = 'text-sm font-medium text-slate-700 hover:text-brand-700';

function AccountLinks() {
  const { status, user } = useSelector((state) => state.auth);

  if (status === 'loggedIn') {
    return (
      <>
        {isStaff(user) && <Link to="/admin" className={linkClass}>Admin</Link>}
        <Link to="/account" className={`${linkClass} max-w-40 truncate`}>{user.name}</Link>
        <LogoutButton className={`${linkClass} disabled:opacity-60`} />
      </>
    );
  }
  // Show nothing during the first check, so "Login" does not flash for logged-in users.
  if (status === 'idle' || status === 'checking') return null;
  return (
    <>
      <Link to="/login" className={linkClass}>Login</Link>
      <Link to="/register" className={linkClass}>Register</Link>
    </>
  );
}

// Shows the current route, or `children` when used outside the routes.
export function CustomerLayout({ children = <Outlet /> }) {
  return (
    <div className="min-h-screen bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <nav aria-label="Main" className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-4">
          <Link to="/" className="text-xl font-bold text-brand-700">StockFlow</Link>
          <div className="flex flex-wrap items-center gap-4"><AccountLinks /></div>
        </nav>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-10">
        {children}
      </main>
    </div>
  );
}
