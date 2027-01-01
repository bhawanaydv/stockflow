import { useState } from 'react';
import { useSelector } from 'react-redux';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { FilterForm, SelectFilter } from '../../components/Filters.jsx';
import { LoadError, Loading, Notice } from '../../components/PageState.jsx';
import { Pagination } from '../../components/Pagination.jsx';
import { plainButton, textLink } from '../../components/styles.js';
import { canManageStock } from '../../features/auth/roles.js';
import { toQuery } from '../../features/catalogue/productFilters.js';
import { readStockFilters } from '../../features/inventory/filters.js';
import { formatUnits } from '../../features/inventory/format.js';
import { StockDialog } from '../../features/inventory/StockDialog.jsx';
import { StockNumbers } from '../../features/inventory/StockNumbers.jsx';
import { ThresholdDialog } from '../../features/inventory/ThresholdDialog.jsx';
import { WarehouseFilter } from '../../features/inventory/WarehouseFilter.jsx';
import { useApi } from '../../hooks/useApi.js';

function StockRow({ row, canManage, onOpen }) {
  const { variant, product, warehouse } = row;
  const place = `${variant.sku} in ${warehouse.code}`;
  const button = (action, label) => (
    <button type="button" aria-label={`${label}: ${place}`} onClick={() => onOpen(action)} className={plainButton}>{label}</button>
  );
  return (
    <li className="p-4">
      <h2 className="font-medium wrap-anywhere text-slate-900">
        <Link to={`/admin/products/${product.id}`} className={textLink}>{product.name}</Link> – {variant.name}
        {row.isLowStock && <span className="ml-2 inline-block rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-900">Low stock</span>}
      </h2>
      <p className="mt-1 text-sm wrap-anywhere text-slate-600">
        SKU {variant.sku}{!variant.isActive && ' (inactive)'} · {warehouse.code} – {warehouse.name}
      </p>
      <StockNumbers stock={row} />
      {row.reorderThreshold > 0 && <p className="mt-1 text-sm text-slate-600">Low below {formatUnits(row.reorderThreshold)} available</p>}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {canManage && button('count', 'Count')}
        {row.available > 0 && button('damage', 'Report damage')}
        {canManage && row.damaged > 0 && button('writeOff', 'Write off')}
        {canManage && button('threshold', 'Low-stock level')}
        <Link
          to={`/admin/stock-history?variantId=${variant.id}&warehouseId=${warehouse.id}`}
          aria-label={`History: ${place}`} className={`px-1 text-sm ${textLink}`}
        >
          History
        </Link>
      </div>
    </li>
  );
}

export function StockPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const canManage = useSelector((store) => canManageStock(store.auth.user));
  const filters = readStockFilters(params);
  const { data, error, isLoading, reload } = useApi(`/inventory${toQuery(filters)}`);
  const [dialog, setDialog] = useState(null); // null or { action, row }
  const [notice, setNotice] = useState('');

  const linkTo = (changes) => `/admin/stock${toQuery({ ...filters, ...changes })}`;
  const hasFilters = Boolean(filters.search || filters.warehouseId || filters.variantId || filters.lowStock);

  function finish(message) {
    setDialog(null);
    setNotice(message);
    reload();
  }
  const close = (message) => (message ? finish(message) : setDialog(null));

  return (
    <>
      <h1 className="text-2xl font-bold text-slate-900">Stock</h1>
      {canManage && (
        <p className="mt-1 text-sm text-slate-600">
          To add stock of a variant for the first time, open its <Link to="/admin/products" className={textLink}>product</Link> and choose “Count stock”.
        </p>
      )}
      <Notice>{notice}</Notice>
      <FilterForm searchLabel="Product or SKU" search={filters.search} onApply={(changes) => navigate(linkTo({ ...changes, page: 1 }))}>
        {(apply) => (
          <>
            {canManage && <WarehouseFilter value={filters.warehouseId} onChange={(warehouseId) => apply({ warehouseId })} />}
            <SelectFilter label="Stock level" value={filters.lowStock} onChange={(lowStock) => apply({ lowStock })}>
              <option value="">All</option>
              <option value="true">Low stock only</option>
            </SelectFilter>
          </>
        )}
      </FilterForm>
      {filters.variantId && <p className="mt-3 text-sm text-slate-600">Only one variant is shown.</p>}
      {hasFilters && <Link to="/admin/stock" className={`mt-3 inline-block text-sm ${textLink}`}>Clear filters</Link>}

      {error && <LoadError error={error} onRetry={reload} />}
      {isLoading && !data && <Loading />}
      {data && (
        <div aria-busy={isLoading} className={isLoading ? 'opacity-60' : ''}>
          <p role="status" aria-label="Number of entries" className="mt-4 text-sm text-slate-600">
            {data.total === 1 ? '1 entry' : `${data.total} entries`}
          </p>
          {data.inventory.length > 0 && (
            <ul className="mt-4 divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white">
              {data.inventory.map((row) => (
                <StockRow key={row.id} row={row} canManage={canManage} onOpen={(action) => setDialog({ action, row })} />
              ))}
            </ul>
          )}
          {data.total === 0 && <p className="mt-4 text-slate-600">{hasFilters ? 'No stock matches these filters.' : 'No stock yet.'}</p>}
          {data.total > 0 && data.inventory.length === 0 && (
            <p className="mt-4 text-slate-600">This page is empty. <Link to={linkTo({ page: 1 })} className={textLink}>Go to the first page</Link></p>
          )}
          {data.inventory.length > 0 && (
            <Pagination page={data.page} pageSize={data.pageSize} total={data.total} linkTo={(page) => linkTo({ page })} />
          )}
        </div>
      )}

      {dialog?.action === 'threshold' && <ThresholdDialog row={dialog.row} onDone={finish} onClose={close} />}
      {dialog && dialog.action !== 'threshold' && (
        <StockDialog action={dialog.action} variant={dialog.row.variant} warehouse={dialog.row.warehouse} onDone={finish} onClose={close} />
      )}
    </>
  );
}
