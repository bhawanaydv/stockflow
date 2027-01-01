import { useState } from 'react';
import { useSelector } from 'react-redux';
import { Form } from '../../components/Form.jsx';
import { FormField } from '../../components/FormField.jsx';
import { Modal } from '../../components/Modal.jsx';
import { LoadError, Loading, Notice, StatusBadge } from '../../components/PageState.jsx';
import { plainButton, primaryButton } from '../../components/styles.js';
import { isAdmin } from '../../features/auth/roles.js';
import { ItemActions } from '../../features/catalogue/ItemActions.jsx';
import { onlyChanges } from '../../features/catalogue/validation.js';
import { checkWarehouse, toWarehouseInput } from '../../features/warehouses/validation.js';
import { useApi } from '../../hooks/useApi.js';
import { request } from '../../services/api.js';

const OFF_NOTE = 'Its stock can no longer be changed and nobody can be assigned to it. This is only possible when it is empty and has no active staff or open orders.';

// warehouse: null for a new one
function WarehouseDialog({ warehouse, onSave, onClose }) {
  const withCode = !warehouse;
  return (
    <Modal title={warehouse ? `Edit ${warehouse.code}` : 'Add warehouse'} onClose={onClose}>
      <Form
        submitLabel={warehouse ? 'Save warehouse' : 'Add warehouse'}
        validate={(values) => checkWarehouse(values, { withCode })}
        onSubmit={(values) => onSave(toWarehouseInput(values, { withCode }))}
      >
        {(errors) => (
          <>
            {withCode && (
              <FormField label="Code" name="code" maxLength={10} autoComplete="off" hint="For example DEL. It cannot be changed later." error={errors.code} />
            )}
            <FormField label="Name" name="name" maxLength={100} autoComplete="off" defaultValue={warehouse?.name} error={errors.name} />
            <FormField label="Address" name="addressLine" maxLength={200} autoComplete="off" defaultValue={warehouse?.addressLine} error={errors.addressLine} />
            <FormField label="City" name="city" maxLength={100} autoComplete="off" defaultValue={warehouse?.city} error={errors.city} />
            <FormField label="State" name="state" maxLength={100} autoComplete="off" defaultValue={warehouse?.state} error={errors.state} />
            <FormField label="Pincode" name="pincode" inputMode="numeric" maxLength={6} autoComplete="off" defaultValue={warehouse?.pincode} error={errors.pincode} />
          </>
        )}
      </Form>
      <button type="button" onClick={onClose} className={`mt-3 w-full ${plainButton}`}>Cancel</button>
    </Modal>
  );
}

export function WarehousesPage() {
  const { data, error, reload } = useApi('/warehouses');
  const canManage = useSelector((store) => isAdmin(store.auth.user));
  const [editing, setEditing] = useState(null); // null, 'new' or a warehouse
  const [notice, setNotice] = useState('');
  const isNew = editing === 'new';

  function finish(message) {
    setNotice(message);
    reload();
  }

  async function save(input) {
    if (isNew) await request('post', '/warehouses', input);
    else {
      const changes = onlyChanges(editing, input);
      if (Object.keys(changes).length > 0) await request('patch', `/warehouses/${editing.id}`, changes);
    }
    setEditing(null);
    finish(isNew ? 'Warehouse added.' : 'Warehouse saved.');
  }

  async function setActive(id, isActive) {
    await request('patch', `/warehouses/${id}`, { isActive });
    finish(isActive ? 'Warehouse activated.' : 'Warehouse deactivated.');
  }

  async function remove(id) {
    await request('delete', `/warehouses/${id}`);
    finish('Warehouse deleted.');
  }

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-slate-900">Warehouses</h1>
        {canManage && <button type="button" onClick={() => setEditing('new')} className={primaryButton}>Add warehouse</button>}
      </div>
      <Notice>{notice}</Notice>

      {error && <LoadError error={error} onRetry={reload} />}
      {!data && !error && <Loading />}
      {data?.warehouses.length === 0 && <p className="mt-6 text-slate-600">No warehouses yet.</p>}
      {data?.warehouses.length > 0 && (
        <ul className="mt-6 divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white">
          {data.warehouses.map((warehouse) => (
            <li key={warehouse.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
              <div className="min-w-0">
                <h2 className="font-medium wrap-anywhere text-slate-900">
                  {warehouse.code} – {warehouse.name} <StatusBadge isActive={warehouse.isActive} />
                </h2>
                <p className="mt-1 text-sm wrap-anywhere text-slate-600">
                  {warehouse.addressLine}, {warehouse.city}, {warehouse.state} {warehouse.pincode}
                </p>
              </div>
              {canManage && (
                <div className="flex flex-wrap gap-2">
                  <button type="button" aria-label={`Edit ${warehouse.code}`} onClick={() => setEditing(warehouse)} className={plainButton}>Edit</button>
                  <ItemActions
                    kind="warehouse" name={warehouse.code} isActive={warehouse.isActive}
                    offNote={OFF_NOTE} inactiveNote="This warehouse is already inactive."
                    onSetActive={(isActive) => setActive(warehouse.id, isActive)}
                    onDelete={() => remove(warehouse.id)}
                  />
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      {editing && <WarehouseDialog warehouse={isNew ? null : editing} onSave={save} onClose={() => setEditing(null)} />}
    </>
  );
}
