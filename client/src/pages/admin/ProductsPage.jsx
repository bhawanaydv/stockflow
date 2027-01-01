import { useSelector } from 'react-redux';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router';
import { FilterForm, SelectFilter } from '../../components/Filters.jsx';
import { LoadError, Loading, Notice, StatusBadge } from '../../components/PageState.jsx';
import { Pagination } from '../../components/Pagination.jsx';
import { primaryButton, textLink } from '../../components/styles.js';
import { canManageCatalogue } from '../../features/auth/roles.js';
import { formatPriceRange } from '../../features/catalogue/format.js';
import { readFilters, toQuery } from '../../features/catalogue/productFilters.js';
import { ProductImage } from '../../features/catalogue/ProductImage.jsx';
import { useApi } from '../../hooks/useApi.js';

function Filters({ filters, categories, onApply }) {
  const isKnown = !filters.categoryId || categories.some(({ id }) => String(id) === filters.categoryId);
  return (
    <FilterForm searchLabel="Name or SKU" search={filters.search} onApply={onApply}>
      {(apply) => (
        <>
          <SelectFilter label="Category" value={filters.categoryId} onChange={(categoryId) => apply({ categoryId })}>
            <option value="">All categories</option>
            {!isKnown && <option value={filters.categoryId}>Selected category</option>}
            {categories.map(({ id, name, isActive }) => <option key={id} value={id}>{isActive ? name : `${name} (inactive)`}</option>)}
          </SelectFilter>
          <SelectFilter label="Status" value={filters.isActive} onChange={(isActive) => apply({ isActive })}>
            <option value="">All</option>
            <option value="true">Active</option>
            <option value="false">Inactive</option>
          </SelectFilter>
          <SelectFilter label="Sort by" value={filters.sort} onChange={(sort) => apply({ sort })}>
            <option value="">Newest first</option>
            <option value="name">Name</option>
          </SelectFilter>
        </>
      )}
    </FilterForm>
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
