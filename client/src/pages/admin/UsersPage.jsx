import { useState } from 'react';
import { useSelector } from 'react-redux';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { FilterForm, SelectFilter } from '../../components/Filters.jsx';
import { LoadError, Loading, Notice, StatusBadge } from '../../components/PageState.jsx';
import { Pagination } from '../../components/Pagination.jsx';
import { plainButton, primaryButton, textLink } from '../../components/styles.js';
import { isStaff, ROLE_LABELS } from '../../features/auth/roles.js';
import { ItemActions } from '../../features/catalogue/ItemActions.jsx';
import { toQuery } from '../../features/catalogue/productFilters.js';
import { AccessDialog, AddStaffDialog, ResetPasswordDialog } from '../../features/users/UserDialogs.jsx';
import { readUserFilters } from '../../features/users/userFilters.js';
import { useApi } from '../../hooks/useApi.js';
import { request } from '../../services/api.js';

const OFF_NOTE = 'They are logged out at once and cannot log in again. Nothing is deleted, and you can activate the account again.';

function UserRow({ user, warehouse, isMe, onOpen, onSetActive }) {
  const closed = warehouse?.isActive === false;
  return (
    <li className="flex flex-wrap items-center justify-between gap-3 p-4">
      <div className="min-w-0">
        <h2 className="font-medium wrap-anywhere text-slate-900">{user.name} <StatusBadge isActive={user.isActive} /></h2>
        <p className="mt-1 text-sm wrap-anywhere text-slate-600">{user.email}{user.phone && ` · ${user.phone}`}</p>
        <p className="mt-1 text-sm wrap-anywhere text-slate-600">
          {ROLE_LABELS[user.role]}
          {user.warehouseId && ` · ${warehouse ? `${warehouse.code} – ${warehouse.name}` : `Warehouse ${user.warehouseId}`}`}
          {closed && ' (inactive)'}
        </p>
        {user.mustChangePassword && <p className="mt-1 text-sm text-slate-600">Has a temporary password</p>}
      </div>
      {isMe ? <p className="text-sm text-slate-600">This is you. <Link to="/account" className={textLink}>My account</Link></p> : (
        <div className="flex flex-wrap gap-2">
          {isStaff(user) && (
            <>
              <button type="button" aria-label={`Change access of ${user.name}`} onClick={() => onOpen('access')} className={plainButton}>Change access</button>
              <button type="button" aria-label={`Reset password of ${user.name}`} onClick={() => onOpen('password')} className={plainButton}>Reset password</button>
            </>
          )}
          <ItemActions
            kind="account" name={user.name} isActive={user.isActive} offNote={OFF_NOTE} onSetActive={onSetActive}
            onNote={closed ? 'Their warehouse is inactive. Use “Change access” to choose another one first.' : undefined}
          />
        </div>
      )}
    </li>
  );
}

export function UsersPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const myId = useSelector((store) => store.auth.user.id);
  const filters = readUserFilters(params);
  const { data, error, isLoading, reload } = useApi(`/users${toQuery(filters)}`);
  // If this fails, the list still works and shows warehouse numbers instead of names.
  const warehouses = useApi('/warehouses');
  const [dialog, setDialog] = useState(null); // null or { kind: 'add' | 'access' | 'password', user }
  const [notice, setNotice] = useState('');

  const linkTo = (changes) => `/admin/users${toQuery({ ...filters, ...changes })}`;
  const hasFilters = Boolean(filters.search || filters.role || filters.isActive);
  const close = () => setDialog(null);

  function finish(message) {
    close();
    setNotice(message);
    reload();
  }

  async function setActive(user, isActive) {
    await request('patch', `/users/${user.id}`, { isActive });
    finish(isActive ? `Account of ${user.name} activated.` : `Account of ${user.name} deactivated.`);
  }

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-slate-900">Users</h1>
        <button type="button" onClick={() => setDialog({ kind: 'add' })} className={primaryButton}>Add staff</button>
      </div>
      <Notice>{notice}</Notice>
      <FilterForm searchLabel="Name or email" search={filters.search} onApply={(changes) => navigate(linkTo({ ...changes, page: 1 }))}>
        {(apply) => (
          <>
            <SelectFilter label="Role" value={filters.role} onChange={(role) => apply({ role })}>
              <option value="">All roles</option>
              {Object.entries(ROLE_LABELS).map(([role, label]) => <option key={role} value={role}>{label}</option>)}
            </SelectFilter>
            <SelectFilter label="Status" value={filters.isActive} onChange={(isActive) => apply({ isActive })}>
              <option value="">All</option>
              <option value="true">Active</option>
              <option value="false">Inactive</option>
            </SelectFilter>
          </>
        )}
      </FilterForm>
      {hasFilters && <Link to="/admin/users" className={`mt-3 inline-block text-sm ${textLink}`}>Clear filters</Link>}

      {error && <LoadError error={error} onRetry={reload} />}
      {isLoading && !data && <Loading />}
      {data && (
        <div aria-busy={isLoading} className={isLoading ? 'opacity-60' : ''}>
          <p role="status" aria-label="Number of users" className="mt-4 text-sm text-slate-600">
            {data.total === 1 ? '1 user' : `${data.total} users`}
          </p>
          {data.users.length > 0 && (
            <ul className="mt-4 divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white">
              {data.users.map((user) => (
                <UserRow
                  key={user.id} user={user} isMe={user.id === myId}
                  warehouse={warehouses.data?.warehouses.find(({ id }) => id === user.warehouseId)}
                  onOpen={(kind) => setDialog({ kind, user })}
                  onSetActive={(isActive) => setActive(user, isActive)}
                />
              ))}
            </ul>
          )}
          {data.total === 0 && <p className="mt-4 text-slate-600">No user matches these filters.</p>}
          {data.total > 0 && data.users.length === 0 && (
            <p className="mt-4 text-slate-600">This page is empty. <Link to={linkTo({ page: 1 })} className={textLink}>Go to the first page</Link></p>
          )}
          {data.users.length > 0 && (
            <Pagination page={data.page} pageSize={data.pageSize} total={data.total} linkTo={(page) => linkTo({ page })} />
          )}
        </div>
      )}

      {dialog?.kind === 'add' && <AddStaffDialog warehouses={warehouses} onDone={finish} onClose={close} />}
      {dialog?.kind === 'access' && <AccessDialog user={dialog.user} warehouses={warehouses} onDone={finish} onClose={close} />}
      {dialog?.kind === 'password' && <ResetPasswordDialog user={dialog.user} onDone={finish} onClose={close} />}
    </>
  );
}
