import { useEffect, useRef } from 'react';
import { plainButton } from './styles.js';

const control = 'mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-base font-normal text-slate-900';

// The search box and filters above a list. onApply(changes) puts them into the address, which
// then loads the list. children(apply) returns the other filters.
export function FilterForm({ searchLabel, search, onApply, children }) {
  const searchRef = useRef(null);
  // Back and "Clear filters" change the address, not the input.
  useEffect(() => { searchRef.current.value = search; }, [search]);

  const apply = (changes) => onApply({ search: searchRef.current.value.trim(), ...changes });

  return (
    <form
      role="search" className="mt-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-4"
      onSubmit={(event) => { event.preventDefault(); apply({}); }}
    >
      <div>
        <label htmlFor="search" className="block text-sm font-medium text-slate-700">{searchLabel}</label>
        <div className="flex gap-2">
          <input id="search" ref={searchRef} type="search" maxLength={100} className={`${control} min-w-0`} />
          <button type="submit" className={`mt-1 ${plainButton}`}>Search</button>
        </div>
      </div>
      {children(apply)}
    </form>
  );
}

// The options are the children.
export function SelectFilter({ label, value, onChange, children }) {
  return (
    <label className="block text-sm font-medium text-slate-700">
      {label}
      <select value={value} onChange={(event) => onChange(event.target.value)} className={control}>{children}</select>
    </label>
  );
}

// Half-typed dates are ignored until isValid(value), and are not wiped while someone types.
export function DateFilter({ label, value, isValid, onChange }) {
  const ref = useRef(null);
  useEffect(() => { if (ref.current.value !== value) ref.current.value = value; }, [value]);
  return (
    <label className="block text-sm font-medium text-slate-700">
      {label}
      <input
        ref={ref} type="date" className={control}
        onChange={({ target }) => { if (!target.value || isValid(target.value)) onChange(target.value); }}
      />
    </label>
  );
}
