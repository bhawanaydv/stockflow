import { useState } from 'react';
import { Link } from 'react-router';
import { Form } from '../../components/Form.jsx';
import { Modal } from '../../components/Modal.jsx';
import { StatusBadge } from '../../components/PageState.jsx';
import { plainButton, textLink } from '../../components/styles.js';
import { request } from '../../services/api.js';
import { StockDialog } from '../inventory/StockDialog.jsx';
import { formatPrice } from './format.js';
import { ItemActions } from './ItemActions.jsx';
import { checkVariant, onlyChanges, toVariantInput } from './validation.js';
import { VariantFields } from './VariantFields.jsx';

const OFF_NOTE = 'It will no longer be for sale. Past orders and stock history stay as they are, and you can activate it again.';

function VariantDetails({ variant, showCost }) {
  const attributes = Object.entries(variant.attributes).map(([name, value]) => `${name}: ${value}`);
  return (
    <div className="min-w-0">
      <h3 className="font-medium break-words text-slate-900">{variant.name} <StatusBadge isActive={variant.isActive} /></h3>
      <p className="mt-1 text-sm break-words text-slate-600">SKU {variant.sku}</p>
      {attributes.length > 0 && <p className="text-sm break-words text-slate-600">{attributes.join(', ')}</p>}
      <p className="mt-1 text-slate-900">{formatPrice(variant.price)}</p>
      <Link to={`/admin/stock?variantId=${variant.id}`} aria-label={`Stock of ${variant.name}`} className={`text-sm ${textLink}`}>Stock</Link>
      {showCost && variant.averageCost !== undefined && (
        <p className="text-sm text-slate-600">
          Average cost: {Number(variant.averageCost) > 0 ? formatPrice(variant.averageCost) : 'no purchases yet'}
        </p>
      )}
    </div>
  );
}

// onChange(variants, message) receives the new list after every saved change.
export function VariantsSection({ product, canManage, onChange }) {
  const [editing, setEditing] = useState(null); // null, 'new' or a variant
  const [counting, setCounting] = useState(null); // null or a variant
  const { variants } = product;
  const url = `/products/${product.id}/variants`;
  const isNew = editing === 'new';

  const replace = (variant) => variants.map((old) => (old.id === variant.id ? variant : old));

  function finishCount(message) {
    setCounting(null);
    if (message) onChange(variants, message);
  }

  async function save(values) {
    const input = toVariantInput(values, { withSku: isNew });
    if (isNew) {
      const { variant } = await request('post', url, input);
      onChange([...variants, variant], 'Variant added.');
    } else {
      const changes = onlyChanges(editing, input);
      if (Object.keys(changes).length > 0) {
        const { variant } = await request('patch', `${url}/${editing.id}`, changes);
        onChange(replace(variant), 'Variant saved.');
      }
    }
    setEditing(null);
  }

  async function setActive(id, isActive) {
    const { variant } = await request('patch', `${url}/${id}`, { isActive });
    onChange(replace(variant), isActive ? 'Variant activated.' : 'Variant deactivated.');
  }

  async function remove(id) {
    await request('delete', `${url}/${id}`);
    onChange(variants.filter((variant) => variant.id !== id), 'Variant deleted.');
  }

  return (
    <section aria-label="Variants" className="mt-6 rounded-lg border border-slate-200 bg-white p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold text-slate-900">Variants</h2>
        {canManage && <button type="button" onClick={() => setEditing('new')} className={plainButton}>Add variant</button>}
      </div>
      <ul className="mt-2 divide-y divide-slate-200">
        {variants.map((variant) => (
          <li key={variant.id} className="flex flex-wrap items-start justify-between gap-3 py-4">
            <VariantDetails variant={variant} showCost={canManage} />
            {canManage && (
              <div className="flex flex-wrap gap-2">
                <button type="button" aria-label={`Edit ${variant.name}`} onClick={() => setEditing(variant)} className={plainButton}>Edit</button>
                <button type="button" aria-label={`Count stock of ${variant.name}`} onClick={() => setCounting(variant)} className={plainButton}>Count stock</button>
                <ItemActions
                  kind="variant" name={variant.name} isActive={variant.isActive} offNote={OFF_NOTE}
                  onSetActive={(isActive) => setActive(variant.id, isActive)}
                  onDelete={() => remove(variant.id)}
                />
              </div>
            )}
          </li>
        ))}
      </ul>

      {counting && <StockDialog action="count" variant={counting} onDone={finishCount} onClose={finishCount} />}
      {editing && (
        <Modal title={isNew ? 'Add variant' : `Edit ${editing.name}`} onClose={() => setEditing(null)}>
          <Form
            submitLabel={isNew ? 'Add variant' : 'Save variant'}
            validate={(values) => checkVariant(values, { withSku: isNew })}
            onSubmit={save}
          >
            {(errors) => <VariantFields variant={isNew ? undefined : editing} errors={errors} />}
          </Form>
          <button type="button" onClick={() => setEditing(null)} className={`mt-3 w-full ${plainButton}`}>Cancel</button>
        </Modal>
      )}
    </section>
  );
}
