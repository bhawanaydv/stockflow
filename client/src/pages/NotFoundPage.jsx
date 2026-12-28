import { Link } from 'react-router';

export function NotFoundPage() {
  return (
    <>
      <h1 className="text-2xl font-bold text-slate-900">Page not found</h1>
      <Link to="/" className="mt-4 inline-block font-medium text-brand-700 underline">Go to home</Link>
    </>
  );
}
