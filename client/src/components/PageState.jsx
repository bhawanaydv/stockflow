import { plainButton } from './styles.js';

export function Loading() {
  return <p role="status" className="mt-6 text-slate-600">Loading…</p>;
}

export function LoadError({ error, onRetry }) {
  return (
    <div role="alert" className="mt-6 rounded-md bg-red-50 p-4 text-red-800">
      <p>{error.message}</p>
      <button type="button" onClick={onRetry} className={`mt-3 ${plainButton}`}>Try again</button>
    </div>
  );
}

// Tells the user that something worked. Always rendered, so screen readers notice new text.
export function Notice({ children }) {
  return (
    <div role="status" aria-label="Result">
      {children && <p className="mt-4 rounded-md bg-brand-50 px-3 py-2 text-sm text-brand-700">{children}</p>}
    </div>
  );
}

export function StatusBadge({ isActive }) {
  const colours = isActive ? 'bg-brand-50 text-brand-700' : 'bg-slate-200 text-slate-700';
  return (
    <span className={`inline-block rounded-full px-2 py-0.5 text-xs font-medium ${colours}`}>
      {isActive ? 'Active' : 'Inactive'}
    </span>
  );
}
