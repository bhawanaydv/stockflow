import { SystemStatus } from '../../features/health/SystemStatus.jsx';

export function HomePage() {
  return (
    <>
      <h1 className="text-3xl font-bold text-slate-900">StockFlow store</h1>
      <p className="mt-2 mb-8 text-slate-600">The product catalogue will appear here.</p>
      <SystemStatus />
    </>
  );
}
