import { useEffect } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { fetchHealth } from './healthSlice.js';

function StatusRow({ label, loading, up }) {
  const text = loading ? 'Checking…' : up ? 'Connected' : 'Not reachable';
  const color = loading ? 'text-slate-500' : up ? 'text-emerald-700' : 'text-red-700';
  return (
    <li className="flex justify-between py-3">
      <span className="text-slate-700">{label}</span>
      <span className={`font-medium ${color}`}>{text}</span>
    </li>
  );
}

export function SystemStatus() {
  const dispatch = useDispatch();
  const { loading, server, database } = useSelector((state) => state.health);

  useEffect(() => {
    dispatch(fetchHealth());
  }, [dispatch]);

  return (
    <section className="max-w-md rounded-lg border border-slate-200 bg-white p-6">
      <h2 className="text-lg font-semibold text-slate-900">System status</h2>
      <ul className="mt-2 divide-y divide-slate-100" aria-live="polite">
        <StatusRow label="API server" loading={loading} up={server} />
        <StatusRow label="Database" loading={loading} up={database} />
      </ul>
      <button
        type="button"
        disabled={loading}
        onClick={() => dispatch(fetchHealth())}
        className="mt-4 rounded-md bg-brand-700 px-4 py-2 text-sm font-medium text-white hover:bg-brand-600 disabled:opacity-60"
      >
        Check again
      </button>
    </section>
  );
}
