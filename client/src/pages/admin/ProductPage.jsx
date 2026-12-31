import { useState } from 'react';
import { useSelector } from 'react-redux';
import { Link, useLocation, useNavigate, useParams } from 'react-router';
import { Form } from '../../components/Form.jsx';
import { LoadError, Loading, Notice, StatusBadge } from '../../components/PageState.jsx';
import { textLink } from '../../components/styles.js';
import { canManageCatalogue } from '../../features/auth/roles.js';
import { ImagesSection } from '../../features/catalogue/ImagesSection.jsx';
import { ItemActions } from '../../features/catalogue/ItemActions.jsx';
import { ProductFields } from '../../features/catalogue/ProductFields.jsx';
import { checkProduct, onlyChanges, toProductInput } from '../../features/catalogue/validation.js';
import { VariantsSection } from '../../features/catalogue/VariantsSection.jsx';
import { useApi } from '../../hooks/useApi.js';
import { request } from '../../services/api.js';

const OFF_NOTE = 'It will no longer be for sale. Past orders and stock history stay as they are, and you can activate it again.';

function EditDetails({ product, onSave }) {
  const { data, error, reload } = useApi('/categories');
  if (error) return <LoadError error={error} onRetry={reload} />;
  if (!data) return <Loading />;
  return (
    <div className="max-w-xl">
      <Form submitLabel="Save details" validate={checkProduct} onSubmit={onSave}>
        {(errors) => <ProductFields product={product} categories={data.categories} errors={errors} />}
      </Form>
    </div>
  );
}

function Product({ id }) {
  const navigate = useNavigate();
  const { state } = useLocation();
  const canManage = useSelector((store) => canManageCatalogue(store.auth.user));
  const { data, error, reload, setData } = useApi(`/products/${id}`);
  const [notice, setNotice] = useState(state?.notice ?? '');

  if (error?.code === 'PRODUCT_NOT_FOUND') return <ProductNotFound />;
  if (error) return <LoadError error={error} onRetry={reload} />;
  if (!data) return <Loading />;
  const { product } = data;

  function show(changed, message) {
    setData((current) => ({ product: { ...current.product, ...changed } }));
    setNotice(message);
  }

  async function saveDetails(values) {
    const changes = onlyChanges(product, toProductInput(values));
    if (Object.keys(changes).length === 0) return setNotice('Nothing to save.');
    show((await request('patch', `/products/${id}`, changes)).product, 'Product saved.');
  }

  async function setActive(isActive) {
    const answer = await request('patch', `/products/${id}`, { isActive });
    show(answer.product, isActive ? 'Product activated.' : 'Product deactivated.');
  }

  async function remove() {
    await request('delete', `/products/${id}`);
    navigate('/admin/products', { replace: true, state: { notice: 'Product deleted.' } });
  }

  return (
    <>
      <div className="mt-2 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold wrap-anywhere text-slate-900">{product.name}</h1>
          <p className="mt-1 wrap-anywhere text-slate-600">{product.category.name} <StatusBadge isActive={product.isActive} /></p>
          {product.isActive && !product.category.isActive && (
            <p className="mt-1 text-sm text-slate-600">Not for sale, because its category is inactive.</p>
          )}
        </div>
        {canManage && (
          <ItemActions
            kind="product" name={product.name} isActive={product.isActive} offNote={OFF_NOTE}
            onSetActive={setActive} onDelete={remove}
          />
        )}
      </div>
      <Notice>{notice}</Notice>

      <section aria-label="Details" className="mt-6 rounded-lg border border-slate-200 bg-white p-5 sm:p-6">
        <h2 className="text-lg font-semibold text-slate-900">Details</h2>
        {canManage
          ? <EditDetails product={product} onSave={saveDetails} />
          : <p className="mt-2 wrap-anywhere whitespace-pre-line text-slate-600">{product.description}</p>}
      </section>
      <VariantsSection product={product} canManage={canManage} onChange={(variants, message) => show({ variants }, message)} />
      <ImagesSection product={product} canManage={canManage} onChange={show} />
    </>
  );
}

function ProductNotFound() {
  return (
    <>
      <h1 className="mt-2 text-2xl font-bold text-slate-900">Product not found</h1>
      <p className="mt-2 text-slate-600">It may have been deleted.</p>
    </>
  );
}

export function ProductPage() {
  const { id } = useParams();
  const { state } = useLocation();
  // The id becomes part of an API address, so only digits are accepted: "../users" would
  // otherwise call a different endpoint.
  const isId = /^[1-9]\d{0,8}$/.test(id);
  return (
    <>
      <Link to={`/admin/products${state?.list ?? ''}`} className={`text-sm ${textLink}`}>Back to products</Link>
      {isId ? <Product key={id} id={id} /> : <ProductNotFound />}
    </>
  );
}
