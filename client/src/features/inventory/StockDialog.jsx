import { useRef, useState } from 'react';
import { useSelector } from 'react-redux';
import { Form } from '../../components/Form.jsx';
import { FormField } from '../../components/FormField.jsx';
import { Modal } from '../../components/Modal.jsx';
import { LoadError, Loading } from '../../components/PageState.jsx';
import { plainButton } from '../../components/styles.js';
import { useApi } from '../../hooks/useApi.js';
import { request } from '../../services/api.js';
import { ApiError } from '../../services/apiError.js';
import { canManageStock } from '../auth/roles.js';
import { formatUnits } from './format.js';
import { REASONS } from './options.js';
import { StockNumbers } from './StockNumbers.jsx';
import { checkCount, checkQuantity } from './validation.js';

const ACTIONS = {
  count: {
    title: 'Count stock', submit: 'Save count', url: '/inventory/counts', done: 'Count saved.',
    note: 'Enter what is really on the shelf. StockFlow works out the difference.',
    fields: ['countedOnHand', 'countedDamaged'], validate: checkCount,
  },
  damage: {
    title: 'Report damage', submit: 'Report damage', url: '/inventory/damage', done: 'Damage reported.',
    note: 'Damaged units stay on hand, but can no longer be sold.',
    fields: ['quantity'], validate: checkQuantity, limit: 'available',
  },
  writeOff: {
    title: 'Write off', submit: 'Write off', url: '/inventory/write-offs', done: 'Units written off.',
    note: 'For damaged units that have left the warehouse.',
    fields: ['quantity'], validate: checkQuantity, limit: 'damaged',
  },
};
const LABELS = { countedOnHand: 'All units counted', countedDamaged: 'Damaged units among them', quantity: 'Number of units' };

const NO_STOCK = { onHand: 0, reserved: 0, damaged: 0, available: 0, stockVersion: 0 };
const UNCLEAR = ['TIMEOUT', 'NETWORK', 'UNKNOWN']; // no answer from our API: it may have worked
const OUTDATED = ['STOCK_CHANGED', 'INSUFFICIENT_STOCK'];

function messageFor(config, { changed, alreadyApplied }) {
  if (alreadyApplied) return 'This was already saved. It was not applied twice.';
  return changed ? config.done : 'The count matches the stock. Nothing was changed.';
}

// isUnclear (a ref) is true while we do not know whether a request worked.
function StockForm({ action, variantId, warehouseId, isUnclear, onDone }) {
  const config = ACTIONS[action];
  // Loaded when the dialog opens, because the list behind it may be old.
  const { data, error, reload } = useApi(`/inventory?variantId=${variantId}&warehouseId=${warehouseId}`);
  const ownWarehouse = useSelector((store) => !canManageStock(store.auth.user));

  if (error) return <LoadError error={error} onRetry={reload} />;
  if (!data) return <Loading />;
  const [found] = data.inventory;
  if (!found && action !== 'count') return <p className="mt-4 text-slate-600">There is no stock of this variant here any more.</p>;
  const stock = found ?? NO_STOCK;
  const isFirst = stock.stockVersion === 0;

  async function save(values) {
    isUnclear.current = true;
    try {
      const result = await request('post', config.url, {
        // The API takes the warehouse of warehouse staff from their account and refuses another.
        ...(!ownWarehouse && { warehouseId }),
        variantId,
        expectedVersion: stock.stockVersion,
        ...Object.fromEntries(config.fields.map((name) => [name, Number(values[name])])),
        reason: values.reason,
      });
      isUnclear.current = false;
      onDone(messageFor(config, result));
    } catch (err) {
      if (UNCLEAR.includes(err.code)) {
        // Keep the old stockVersion: with it the API recognises the same request and does not
        // apply it twice. Loading the stock again here would lose that protection.
        throw new ApiError(err.code, 'No answer from the server. It may have worked. You can send the same numbers again: they are not applied twice.');
      }
      isUnclear.current = false;
      if (OUTDATED.includes(err.code)) reload(); // the numbers above change, the inputs stay
      throw err;
    }
  }

  return (
    <>
      <StockNumbers stock={stock} />
      <p className="mt-3 text-sm text-slate-600">{config.note}</p>
      <Form submitLabel={config.submit} validate={config.validate} onSubmit={save}>
        {(errors) => (
          <>
            {config.fields.map((name) => (
              <FormField
                key={name} label={LABELS[name]} name={name} inputMode="numeric" maxLength={7} autoComplete="off"
                hint={config.limit && `At most ${formatUnits(stock[config.limit])}`} error={errors[name]}
              />
            ))}
            <FormField as="select" label="Reason" name="reason" defaultValue={action === 'count' && isFirst ? 'Opening stock' : ''} error={errors.reason}>
              <option value="">Choose a reason</option>
              {REASONS[action].map((reason) => <option key={reason}>{reason}</option>)}
            </FormField>
          </>
        )}
      </Form>
    </>
  );
}

function WarehouseSelect({ value, onChange }) {
  const { data, error, reload } = useApi('/warehouses');
  if (error) return <LoadError error={error} onRetry={reload} />;
  const active = data?.warehouses.filter((warehouse) => warehouse.isActive);
  return (
    <FormField
      as="select" label="Warehouse" value={value} onChange={(event) => onChange(event.target.value)}
      hint={active?.length === 0 ? 'There is no active warehouse. An admin has to add one first.' : undefined}
    >
      <option value="">{active ? 'Choose a warehouse' : 'Loading…'}</option>
      {active?.map(({ id, code, name }) => <option key={id} value={id}>{code} – {name}</option>)}
    </FormField>
  );
}

// action: "count", "damage" or "writeOff". Without a `warehouse` the person chooses one.
// onClose(notice) gets a notice if nobody knows whether the last request worked.
export function StockDialog({ action, variant, warehouse, onDone, onClose }) {
  const [warehouseId, setWarehouseId] = useState(warehouse?.id ?? '');
  const isUnclear = useRef(false);

  const close = () => onClose(isUnclear.current ? 'The last request may have worked. Check the stock history before you enter it again.' : undefined);

  return (
    <Modal title={`${ACTIONS[action].title}: ${variant.sku}`} onClose={close}>
      {warehouse
        ? <p className="mt-1 text-sm wrap-anywhere text-slate-600">{variant.name} · {warehouse.code} – {warehouse.name}</p>
        : <WarehouseSelect value={warehouseId} onChange={setWarehouseId} />}
      {warehouseId && (
        <StockForm
          key={warehouseId} action={action} variantId={variant.id} warehouseId={Number(warehouseId)}
          isUnclear={isUnclear} onDone={onDone}
        />
      )}
      <button type="button" onClick={close} className={`mt-3 w-full ${plainButton}`}>Cancel</button>
    </Modal>
  );
}
