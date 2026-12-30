import { useDispatch, useSelector } from 'react-redux';
import { Link } from 'react-router';
import { checkSession } from './authSlice.js';

// Shown while we do not know yet, or could not find out, whether the user is logged in.
export function SessionStatus() {
  const dispatch = useDispatch();
  const status = useSelector((state) => state.auth.status);

  if (status !== 'error') return <p role="status" className="text-slate-600">Loading…</p>;
  return (
    <div role="alert">
      <h1 className="text-xl font-semibold text-slate-900">Could not check your login</h1>
      <p className="mt-2 text-slate-600">The server may be unavailable. This does not mean that you are logged out.</p>
      <div className="mt-6 flex flex-wrap items-center gap-4">
        <button
          type="button"
          onClick={() => dispatch(checkSession())}
          className="rounded-md bg-brand-700 px-4 py-2 font-medium text-white hover:bg-brand-600"
        >
          Try again
        </button>
        <Link to="/" className="font-medium text-brand-700 underline">Go to home</Link>
      </div>
    </div>
  );
}
