import { useId } from 'react';

// `as` can be "select" (with options as children) or "textarea".
export function FormField({ as: Control = 'input', label, error, hint, ...controlProps }) {
  const id = useId();
  const note = error ? `${label} ${error}` : hint;
  return (
    <div className="mt-4">
      <label htmlFor={id} className="block text-sm font-medium text-slate-700">{label}</label>
      <Control
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={note ? `${id}-note` : undefined}
        className={`mt-1 w-full rounded-md border bg-white px-3 py-2 text-slate-900 disabled:bg-slate-100 disabled:text-slate-600 ${error ? 'border-red-600' : 'border-slate-300'}`}
        {...controlProps}
      />
      {note && (
        <p id={`${id}-note`} className={`mt-1 text-sm ${error ? 'text-red-700' : 'text-slate-500'}`}>{note}</p>
      )}
    </div>
  );
}
