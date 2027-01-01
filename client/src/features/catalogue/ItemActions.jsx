import { useState } from 'react';
import { Modal } from '../../components/Modal.jsx';
import { dangerButton, plainButton, plainDangerButton, primaryButton } from '../../components/styles.js';

// The API refuses to delete these. Deactivating is the safe way out.
const CANNOT_DELETE = ['CATEGORY_IN_USE', 'PRODUCT_IN_USE', 'VARIANT_IN_USE', 'LAST_VARIANT', 'WAREHOUSE_IN_USE'];

// The buttons "Deactivate"/"Activate" and "Delete" of a row. Both ask first.
//   kind: what the row is, for example "category"
//   offNote says what deactivating means; onNote and inactiveNote replace the standard texts
//   onSetActive(isActive) and onDelete() return a promise that fails with an ApiError;
//   without onDelete there is no "Delete" button
export function ItemActions({ kind, name, isActive, offNote, onNote, inactiveNote, onSetActive, onDelete }) {
  const [dialog, setDialog] = useState(null); // null, 'status' or 'delete'
  const [sending, setSending] = useState(false);
  const [error, setError] = useState(null);

  function open(which) {
    setError(null);
    setDialog(which);
  }

  async function run(action) {
    setSending(true);
    setError(null);
    try {
      await action();
      setDialog(null);
    } catch (err) {
      setError(err);
    } finally {
      setSending(false);
    }
  }

  const verb = isActive ? 'Deactivate' : 'Activate';
  // A warehouse in use cannot be deactivated either, so look at what was asked.
  const cannotDelete = dialog === 'delete' && CANNOT_DELETE.includes(error?.code);
  const showDeactivate = dialog === 'status' || (cannotDelete && isActive);

  return (
    <div className="flex flex-wrap gap-2">
      <button type="button" aria-label={`${verb} ${name}`} onClick={() => open('status')} className={plainButton}>{verb}</button>
      {onDelete && (
        <button type="button" aria-label={`Delete ${name}`} onClick={() => open('delete')} className={plainDangerButton}>Delete</button>
      )}

      {dialog && (
        <Modal title={`${dialog === 'delete' ? 'Delete' : verb} ${name}?`} locked={sending} onClose={() => setDialog(null)}>
          {!cannotDelete && (
            <p className="mt-2 text-slate-600">
              {dialog === 'delete' && `This cannot be undone. Only a ${kind} that was never used can be deleted.`}
              {dialog === 'status' && (isActive ? offNote : onNote ?? `This makes the ${kind} active again.`)}
            </p>
          )}
          {error && <p role="alert" className="mt-4 rounded-md bg-red-50 px-3 py-2 text-sm text-red-800">{error.message}</p>}
          {cannotDelete && (
            <p className="mt-4 text-slate-600">{isActive ? offNote : inactiveNote ?? `This ${kind} is already inactive, so it is not for sale.`}</p>
          )}
          <div className="mt-6 flex flex-wrap justify-end gap-3">
            <button type="button" disabled={sending} onClick={() => setDialog(null)} className={plainButton}>
              {cannotDelete && !isActive ? 'Close' : 'Cancel'}
            </button>
            {showDeactivate && (
              <button type="button" disabled={sending} onClick={() => run(() => onSetActive(!isActive))} className={primaryButton}>
                {cannotDelete ? 'Deactivate instead' : verb}
              </button>
            )}
            {dialog === 'delete' && !cannotDelete && (
              <button type="button" disabled={sending} onClick={() => run(onDelete)} className={dangerButton}>Delete</button>
            )}
          </div>
        </Modal>
      )}
    </div>
  );
}
