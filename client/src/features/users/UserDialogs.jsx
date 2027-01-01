import { useState } from 'react';
import { Form } from '../../components/Form.jsx';
import { FormField } from '../../components/FormField.jsx';
import { Modal } from '../../components/Modal.jsx';
import { LoadError } from '../../components/PageState.jsx';
import { plainButton } from '../../components/styles.js';
import { request } from '../../services/api.js';
import { ROLE_LABELS, STAFF_ROLES } from '../auth/roles.js';
import { checkNewPassword } from '../auth/validation.js';
import { onlyChanges } from '../catalogue/validation.js';
import { checkAccess, checkStaff, toAccessInput, toStaffInput } from './validation.js';

const ROLE_HINTS = {
  ADMIN: 'Can do everything, including managing users and warehouses.',
  INVENTORY_MANAGER: 'Manages products and the stock of all warehouses.',
  WAREHOUSE_STAFF: 'Sees the stock of one warehouse and reports damage there.',
};

// Role, and the warehouse if the role needs one. `warehouses` is the result of useApi().
function AccessFields({ user, warehouses, errors }) {
  const [role, setRole] = useState(user?.role ?? '');
  const active = warehouses.data?.warehouses.filter((warehouse) => warehouse.isActive);
  const current = active?.some(({ id }) => id === user?.warehouseId) ? user.warehouseId : '';

  return (
    <>
      <FormField as="select" label="Role" name="role" value={role} onChange={(event) => setRole(event.target.value)} hint={ROLE_HINTS[role]} error={errors.role}>
        <option value="">Choose a role</option>
        {STAFF_ROLES.map((name) => <option key={name} value={name}>{ROLE_LABELS[name]}</option>)}
      </FormField>
      {role === 'WAREHOUSE_STAFF' && (warehouses.error
        ? <LoadError error={warehouses.error} onRetry={warehouses.reload} />
        : (
          <FormField
            key={active ? 'loaded' : 'loading'} // the preselected warehouse needs its option first
            as="select" label="Warehouse" name="warehouseId" defaultValue={current} error={errors.warehouseId}
            hint={active?.length === 0 ? 'There is no active warehouse. Add one first.' : undefined}
          >
            <option value="">{active ? 'Choose a warehouse' : 'Loading…'}</option>
            {active?.map(({ id, code, name }) => <option key={id} value={id}>{code} – {name}</option>)}
          </FormField>
        ))}
    </>
  );
}

function PasswordFields({ errors }) {
  return (
    <>
      <FormField label="Temporary password" name="password" type="password" autoComplete="new-password" hint="At least 8 characters. They must replace it after logging in." error={errors.password} />
      <FormField label="Confirm password" name="confirmPassword" type="password" autoComplete="new-password" error={errors.confirmPassword} />
    </>
  );
}

const Cancel = ({ onClose }) => (
  <button type="button" onClick={onClose} className={`mt-3 w-full ${plainButton}`}>Cancel</button>
);

// Each dialog sends its own request, and calls onDone(message) when it worked.

export function AddStaffDialog({ warehouses, onDone, onClose }) {
  async function save(values) {
    const { user } = await request('post', '/users', toStaffInput(values));
    onDone(`Account for ${user.name} added. Tell them the temporary password in person or by phone.`);
  }
  return (
    <Modal title="Add staff" onClose={onClose}>
      <Form submitLabel="Add staff" validate={checkStaff} onSubmit={save}>
        {(errors) => (
          <>
            <FormField label="Name" name="name" maxLength={100} autoComplete="off" error={errors.name} />
            <FormField label="Email" name="email" type="email" maxLength={254} autoComplete="off" error={errors.email} />
            <FormField label="Phone" name="phone" type="tel" autoComplete="off" hint="Optional, 10 to 15 digits" error={errors.phone} />
            <AccessFields warehouses={warehouses} errors={errors} />
            <PasswordFields errors={errors} />
          </>
        )}
      </Form>
      <Cancel onClose={onClose} />
    </Modal>
  );
}

export function AccessDialog({ user, warehouses, onDone, onClose }) {
  async function save(values) {
    const changes = onlyChanges(user, toAccessInput(values));
    if (Object.keys(changes).length > 0) await request('patch', `/users/${user.id}`, changes);
    onDone(`Access of ${user.name} saved.`);
  }
  return (
    <Modal title={`Change access of ${user.name}`} onClose={onClose}>
      <p className="mt-2 text-sm text-slate-600">A change applies at once, even if they are logged in.</p>
      <Form submitLabel="Save access" validate={checkAccess} onSubmit={save}>
        {(errors) => <AccessFields user={user} warehouses={warehouses} errors={errors} />}
      </Form>
      <Cancel onClose={onClose} />
    </Modal>
  );
}

export function ResetPasswordDialog({ user, onDone, onClose }) {
  async function save({ password }) {
    await request('post', `/users/${user.id}/reset-password`, { password });
    onDone(`Password of ${user.name} reset. Tell them the temporary password in person or by phone.`);
  }
  return (
    <Modal title={`Reset password of ${user.name}`} onClose={onClose}>
      <p className="mt-2 text-sm text-slate-600">Their old password stops working and they are logged out everywhere.</p>
      <Form submitLabel="Reset password" validate={(values) => checkNewPassword(values, 'password')} onSubmit={save}>
        {(errors) => <PasswordFields errors={errors} />}
      </Form>
      <Cancel onClose={onClose} />
    </Modal>
  );
}
