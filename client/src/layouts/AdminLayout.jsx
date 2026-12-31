import { useSelector } from 'react-redux';
import { Link, NavLink, Outlet } from 'react-router';
import { LogoutButton } from '../features/auth/LogoutButton.jsx';
import { ROLE_LABELS } from '../features/auth/roles.js';

const linkClass = ({ isActive }) =>
  `block rounded-md px-3 py-2 text-sm hover:bg-slate-800 ${isActive ? 'bg-slate-800 text-white' : ''}`;

export function AdminLayout({ sections }) {
  const user = useSelector((state) => state.auth.user);
  return (
    <div className="min-h-screen bg-slate-50 md:flex">
      <aside className="bg-slate-900 p-4 text-slate-200 md:min-h-screen md:w-60">
        <p className="text-lg font-bold text-white">StockFlow Admin</p>
        <p className="mt-1 text-sm break-words">{user.name} · {ROLE_LABELS[user.role]}</p>
        <nav aria-label="Admin" className="mt-4">
          {sections.filter(({ label, roles }) => label && roles?.includes(user.role)).map(({ path, label }) => (
            <NavLink key={path} to={path ? `/admin/${path}` : '/admin'} end={!path} className={linkClass}>{label}</NavLink>
          ))}
        </nav>
        <div className="mt-4 space-y-2 border-t border-slate-700 pt-4 text-sm">
          <Link to="/account" className="block px-3 hover:text-white">My account</Link>
          <LogoutButton className="block px-3 hover:text-white disabled:opacity-60" />
        </div>
      </aside>
      <main className="min-w-0 flex-1 p-4 sm:p-6 md:p-10">
        <Outlet />
      </main>
    </div>
  );
}
