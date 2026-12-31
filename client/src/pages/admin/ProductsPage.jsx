import { useEffect, useRef } from 'react';
import { useSelector } from 'react-redux';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router';
import { LoadError, Loading, Notice, StatusBadge } from '../../components/PageState.jsx';
import { Pagination } from '../../components/Pagination.jsx';
import { plainButton, primaryButton, textLink } from '../../components/styles.js';
import { canManageCatalogue } from '../../features/auth/roles.js';
import { formatPriceRange } from '../../features/catalogue/format.js';
import { readFilters, toQuery } from '../../features/catalogue/productFilters.js';
import { ProductImage } from '../../features/catalogue/ProductImage.jsx';
import { useApi } from '../../hooks/useApi.js';

const control = 'mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-base font-normal text-slate-900';

// onApply(changes) puts the filters into the address, which then loads the list.
function Filters({ filters, categories, onApply }) {
  const searchRef = useRef(null);
  // Back and "Clear filters" change the address, not the input.
  useEffect(() => { searchRef.current.value = filters.search; }, [filters.search]);

  const apply = (changes) => onApply({ search: searchRef.current.value.trim(), ...changes });
  const isKnown = !filters.categoryId || categories.some(({ id }) => String(id) === filters.categoryId);

  return (
    <form
      role="search" className="mt-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-4"
      onSubmit={(event) => { event.preventDefault(); apply({}); }}
    >
      <div>
        <label htmlFor="search" className="block text-sm font-medium text-slate-700">Name or SKU</label>
        <div className="flex gap-2">
          <input id="search" ref={searchRef} type="search" maxLength={100} className={`${control} min-w-0`} />
          <button type="submit" className={`mt-1 ${plainButton}`}>Search</button>
        </div>
      </div>
      <label className="block text-sm font-medium text-slate-700">
        Category
        <select value={filters.categoryId} onChange={(e) => apply({ categoryId: e.target.value })} className={control}>
          <option value="">All categories</option>
          {!isKnown && <option value={filters.categoryId}>Selected category</option>}
          {categories.map(({ id, name, isActive }) => <option key={id} value={id}>{isActive ? name : `${name} (inactive)`}</option>)}
        </select>
      </label>
      <label className="block text-sm font-medium text-slate-700">
        Status
        <select value={filters.isActive} onChange={(e) => apply({ isActive: e.target.value })} className={control}>
          <option value="">All</option>
          <option value="true">Active</option>
          <option value="false">Inactive</option>
        </select>
      </label>
      <label className="block text-sm font-medium text-slate-700">
        Sort by
        <select value={filters.sort} onChange={(e) => apply({ sort: e.target.value })} className={control}>
          <option value="">Newest first</option>
          <option value="name">Name</option>
        </select>
      </label>
    </form>
  );
}

function ProductTable({ products, query }) {
  return (
    <table className="mt-4 w-full rounded-lg border border-slate-200 bg-white text-left text-sm">
      <thead className="border-b border-slate-200 text-slate-600">
        <tr>
          <th scope="col" className="p-3 font-medium">Product</th>
          <th scope="col" className="hidden p-3 font-medium lg:table-cell">Category</th>
          <th scope="col" className="hidden p-3 font-medium lg:table-cell">Variants</th>
          <th scope="col" className="hidden p-3 font-medium sm:table-cell">Price</th>
          <th scope="col" className="p-3 font-medium">Status</th>
        </tr>
      </thead>
      <tbody className="divide-y divide-slate-200">
        {products.map((product) => (
          <tr key={product.id}>
            <td className="p-3">
              <div className="flex items-center gap-3">
                <ProductImage url={product.imageUrl} alt="" />
                <div className="min-w-0">
                  <Link to={`/admin/products/${product.id}`} state={{ list: query }} className={`${textLink} wrap-anywhere`}>{product.name}</Link>
                  <p className="text-slate-600 sm:hidden">{formatPriceRange(product)}</p>
                  <p className="wrap-anywhere text-slate-600 lg:hidden">{product.category.name}</p>
                </div>
              </div>
            </td>
            <td className="hidden p-3 wrap-anywhere lg:table-cell">{product.category.name}</td>
            <td className="hidden p-3 lg:table-cell">{product.variantCount}</td>
            <td className="hidden p-3 sm:table-cell">{formatPriceRange(product)}</td>
            <td className="p-3">
              <StatusBadge isActive={product.isActive} />
              {product.isActive && !product.category.isActive && <p className="mt-1 text-slate-600">Category inactive</p>}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function ProductsPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { state } = useLocation();
  const canManage = useSelector((store) => canManageCatalogue(store.auth.user));
  const filters = readFilters(params);
  const query = toQuery(filters);
  const { data, error, isLoading, reload } = useApi(`/products${query}`);
  // If this fails, the list still works; only the category filter has no choices.
  const categories = useApi('/categories').data?.categories ?? [];

  const linkTo = (changes) => `/admin/products${toQuery({ ...filters, ...changes })}`;
  const hasFilters = Boolean(filters.search || filters.categoryId || filters.isActive);

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-slate-900">Products</h1>
        {canManage && <Link to="/admin/products/new" className={primaryButton}>Add product</Link>}
      </div>
      <Notice>{state?.notice}</Notice>
      <Filters filters={filters} categories={categories} onApply={(changes) => navigate(linkTo({ ...changes, page: 1 }))} />
      {hasFilters && <Link to={`/admin/products${toQuery({ sort: filters.sort })}`} className={`mt-3 inline-block text-sm ${textLink}`}>Clear filters</Link>}

      {error && <LoadError error={error} onRetry={reload} />}
      {isLoading && !data && <Loading />}
      {data && (
        <div aria-busy={isLoading} className={isLoading ? 'opacity-60' : ''}>
          <p role="status" aria-label="Number of products" className="mt-4 text-sm text-slate-600">
            {data.total === 1 ? '1 product' : `${data.total} products`}
          </p>
          {data.products.length > 0 && <ProductTable products={data.products} query={query} />}
          {data.total === 0 && (
            <p className="mt-4 text-slate-600">{hasFilters ? 'No product matches these filters.' : 'No products yet.'}</p>
          )}
          {data.total > 0 && data.products.length === 0 && (
            <p className="mt-4 text-slate-600">This page is empty. <Link to={linkTo({ page: 1 })} className={textLink}>Go to the first page</Link></p>
          )}
          {data.products.length > 0 && (
            <Pagination page={data.page} pageSize={data.pageSize} total={data.total} linkTo={(page) => linkTo({ page })} />
          )}
        </div>
      )}
    </>
  );
}
