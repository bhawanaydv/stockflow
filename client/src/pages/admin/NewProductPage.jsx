import { Link, useNavigate } from 'react-router';
import { Form } from '../../components/Form.jsx';
import { LoadError, Loading } from '../../components/PageState.jsx';
import { textLink } from '../../components/styles.js';
import { ProductFields } from '../../features/catalogue/ProductFields.jsx';
import { checkProduct, checkVariant, toProductInput, toVariantInput } from '../../features/catalogue/validation.js';
import { VariantFields } from '../../features/catalogue/VariantFields.jsx';
import { useApi } from '../../hooks/useApi.js';
import { request } from '../../services/api.js';

// The API reports errors as "variant.sku". Inputs with the same names get them automatically.
const VARIANT = { prefix: 'variant.', withSku: true };

const validate = (values) => ({ ...checkProduct(values), ...checkVariant(values, VARIANT) });

export function NewProductPage() {
  const navigate = useNavigate();
  const { data, error, reload } = useApi('/categories');

  async function save(values) {
    const { product } = await request('post', '/products', {
      ...toProductInput(values), variant: toVariantInput(values, VARIANT),
    });
    // replace: Back should not open the filled-in form again.
    navigate(`/admin/products/${product.id}`, {
      replace: true, state: { notice: 'Product added. You can now add images and more variants.' },
    });
  }

  const hasActiveCategory = data?.categories.some((category) => category.isActive);
  return (
    <>
      <Link to="/admin/products" className={`text-sm ${textLink}`}>Back to products</Link>
      <h1 className="mt-2 text-2xl font-bold text-slate-900">Add product</h1>
      {error && <LoadError error={error} onRetry={reload} />}
      {!data && !error && <Loading />}
      {data && !hasActiveCategory && (
        <p className="mt-6 text-slate-600">
          A product needs an active category. <Link to="/admin/categories" className={textLink}>Go to categories</Link>
        </p>
      )}
      {hasActiveCategory && (
        <div className="mt-6 max-w-xl rounded-lg border border-slate-200 bg-white p-5 sm:p-6">
          <Form submitLabel="Add product" validate={validate} onSubmit={save}>
            {(errors) => (
              <>
                <ProductFields categories={data.categories} errors={errors} />
                <h2 className="mt-8 text-lg font-semibold text-slate-900">First variant</h2>
                <p className="text-sm text-slate-600">Every product has at least one variant. It has its own SKU and price.</p>
                <VariantFields prefix={VARIANT.prefix} errors={errors} />
              </>
            )}
          </Form>
        </div>
      )}
    </>
  );
}
