import { useSelector } from 'react-redux';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { DateFilter, SelectFilter } from '../../components/Filters.jsx';
import { LoadError, Loading } from '../../components/PageState.jsx';
import { Pagination } from '../../components/Pagination.jsx';
import { textLink } from '../../components/styles.js';
import { canManageStock } from '../../features/auth/roles.js';
import { toQuery } from '../../features/catalogue/productFilters.js';
import { isDay, isWrongOrder, readHistoryFilters, toHistoryQuery } from '../../features/inventory/filters.js';
import { formatChange, formatTime } from '../../features/inventory/format.js';
import { MOVEMENT_LABELS } from '../../features/inventory/options.js';
import { WarehouseFilter } from '../../features/inventory/WarehouseFilter.jsx';
import { useApi } from '../../hooks/useApi.js';

const CHANGES = { onHandDelta: 'On hand', reservedDelta: 'Reserved', damagedDelta: 'Damaged' };
const SOURCES = { orderId: 'Order', goodsReceiptId: 'Goods receipt', transferId: 'Transfer', returnId: 'Return' };

function Movement({ movement }) {
  const { variant, warehouse, createdBy, reason } = movement;
  const source = Object.keys(SOURCES).find((field) => movement[field]);
  const details = [
    reason, source && `${SOURCES[source]} ${movement[source]}`, createdBy ? `by ${createdBy.name}` : 'automatic',
  ].filter(Boolean);
  return (
    <li className="p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4">
        <h2 className="font-medium text-slate-900">{MOVEMENT_LABELS[movement.type]}</h2>
        <time dateTime={movement.createdAt} className="text-sm text-slate-600">{formatTime(movement.createdAt)}</time>
      </div>
      <p className="mt-1 text-sm wrap-anywhere text-slate-600">
        <Link to={`/admin/products/${variant.product.id}`} className={textLink}>{variant.product.name}</Link> – {variant.name} ·
        {' '}SKU {variant.sku} · {warehouse.code} – {warehouse.name}
      </p>
      <p className="mt-1 text-sm font-semibold text-slate-900">
        {Object.entries(CHANGES).filter(([field]) => movement[field] !== 0)
          .map(([field, label]) => `${label} ${formatChange(movement[field])}`).join(', ')}
      </p>
      <p className="mt-1 text-sm wrap-anywhere text-slate-600">{details.join(' · ')}</p>
    </li>
  );
}

export function StockHistoryPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const canManage = useSelector((store) => canManageStock(store.auth.user));
  const filters = readHistoryFilters(params);
  const { data, error, isLoading, reload } = useApi(`/stock-movements${toHistoryQuery(filters)}`);

  const linkTo = (changes) => `/admin/stock-history${toQuery({ ...filters, ...changes })}`;
  const apply = (changes) => navigate(linkTo({ ...changes, page: 1 }));
  const hasFilters = Object.entries(filters).some(([name, value]) => name !== 'page' && value);

  return (
    <>
      <h1 className="text-2xl font-bold text-slate-900">Stock history</h1>
      <p className="mt-1 text-sm text-slate-600">Every change of stock, newest first. Entries cannot be changed; a mistake is corrected with a new count. Times are Indian time.</p>
      <div role="search" className="mt-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <SelectFilter label="Type" value={filters.type} onChange={(type) => apply({ type })}>
          <option value="">All types</option>
          {Object.entries(MOVEMENT_LABELS).map(([type, label]) => <option key={type} value={type}>{label}</option>)}
        </SelectFilter>
        {canManage && <WarehouseFilter value={filters.warehouseId} onChange={(warehouseId) => apply({ warehouseId })} />}
        <DateFilter label="From" value={filters.from} isValid={isDay} onChange={(from) => apply({ from })} />
        <DateFilter label="To" value={filters.to} isValid={isDay} onChange={(to) => apply({ to })} />
      </div>
      {isWrongOrder(filters) && <p role="alert" className="mt-3 text-sm text-red-700">“To” is before “From”, so “To” is ignored.</p>}
      {filters.variantId && <p className="mt-3 text-sm text-slate-600">Only one variant is shown.</p>}
      {hasFilters && <Link to="/admin/stock-history" className={`mt-3 inline-block text-sm ${textLink}`}>Clear filters</Link>}

      {error && <LoadError error={error} onRetry={reload} />}
      {isLoading && !data && <Loading />}
      {data && (
        <div aria-busy={isLoading} className={isLoading ? 'opacity-60' : ''}>
          <p role="status" aria-label="Number of changes" className="mt-4 text-sm text-slate-600">
            {data.total === 1 ? '1 change' : `${data.total} changes`}
          </p>
          {data.movements.length > 0 && (
            <ul className="mt-4 divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white">
              {data.movements.map((movement) => <Movement key={movement.id} movement={movement} />)}
            </ul>
          )}
          {data.total === 0 && <p className="mt-4 text-slate-600">{hasFilters ? 'No change matches these filters.' : 'No changes yet.'}</p>}
          {data.total > 0 && data.movements.length === 0 && (
            <p className="mt-4 text-slate-600">This page is empty. <Link to={linkTo({ page: 1 })} className={textLink}>Go to the first page</Link></p>
          )}
          {data.movements.length > 0 && (
            <Pagination page={data.page} pageSize={data.pageSize} total={data.total} linkTo={(page) => linkTo({ page })} />
          )}
        </div>
      )}
    </>
  );
}
