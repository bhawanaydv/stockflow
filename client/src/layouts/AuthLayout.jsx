import { Link, Outlet } from 'react-router';

export function AuthLayout() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-slate-50 px-4">
      <Link to="/" className="text-2xl font-bold text-brand-700">StockFlow</Link>
      <div className="mt-6 w-full max-w-sm rounded-lg border border-slate-200 bg-white p-6">
        <Outlet />
      </div>
    </main>
  );
}
