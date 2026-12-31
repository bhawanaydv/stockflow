import { Link } from 'react-router';
import { plainButton } from './styles.js';

// linkTo(page) returns the address of a page, so pages can be bookmarked and Back works.
export function Pagination({ page, pageSize, total, linkTo }) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (pages === 1) return null;
  return (
    <nav aria-label="Pages" className="mt-4 flex flex-wrap items-center gap-3 text-sm text-slate-600">
      {page > 1 && <Link to={linkTo(page - 1)} className={plainButton}>Previous</Link>}
      <span>Page {page} of {pages}</span>
      {page < pages && <Link to={linkTo(page + 1)} className={plainButton}>Next</Link>}
    </nav>
  );
}
