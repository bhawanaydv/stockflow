import { NavLink, Outlet } from 'react-router';

// Links for each module are added in the phase that builds it.
export function AdminLayout() {
  return (
    <div className="min-h-screen bg-slate-50 md:flex">
      <aside className="bg-slate-900 p-4 text-slate-200 md:min-h-screen md:w-60">
        <p className="text-lg font-bold text-white">StockFlow Admin</p>
        <nav className="mt-4">
          <NavLink to="/admin" end className="block rounded-md bg-slate-800 px-3 py-2 text-sm">Dashboard</NavLink>
        </nav>
      </aside>
      <main className="flex-1 p-6 md:p-10">
        <Outlet />
      </main>
    </div>
  );
}
