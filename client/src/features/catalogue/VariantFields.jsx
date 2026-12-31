import { useRef, useState } from 'react';
import { FormField } from '../../components/FormField.jsx';
import { plainButton } from '../../components/styles.js';
import { MAX_ATTRIBUTES } from './validation.js';

function AttributeFields({ prefix, attributes, errors }) {
  const nextId = useRef(MAX_ATTRIBUTES);
  const [rows, setRows] = useState(() => {
    const saved = Object.entries(attributes).map(([name, value], id) => ({ id, name, value: String(value) }));
    return saved.length > 0 ? saved : [{ id: 0, name: '', value: '' }];
  });

  return (
    <fieldset className="mt-4">
      <legend className="text-sm font-medium text-slate-700">Attributes</legend>
      <p className="text-sm text-slate-500">What makes this variant different, for example color: Blue.</p>
      {rows.map(({ id, name, value }, i) => (
        <div key={id} className="mt-2 rounded-md border border-slate-200 px-3 pb-3 sm:flex sm:items-start sm:gap-3">
          <div className="flex-1"><FormField label={`Attribute ${i + 1}`} name={`${prefix}attributes.${i}.name`} maxLength={30} defaultValue={name} error={errors[`${prefix}attributes.${i}.name`]} /></div>
          <div className="flex-1"><FormField label={`Value ${i + 1}`} name={`${prefix}attributes.${i}.value`} maxLength={50} defaultValue={value} error={errors[`${prefix}attributes.${i}.value`]} /></div>
          <button
            type="button" aria-label={`Remove attribute ${i + 1}`} className={`mt-3 sm:mt-10 ${plainButton}`}
            onClick={() => setRows(rows.filter((row) => row.id !== id))}
          >
            Remove
          </button>
        </div>
      ))}
      {rows.length < MAX_ATTRIBUTES && (
        <button
          type="button" className={`mt-3 ${plainButton}`}
          onClick={() => setRows([...rows, { id: nextId.current++, name: '', value: '' }])}
        >
          Add attribute
        </button>
      )}
    </fieldset>
  );
}

// The inputs of one variant. Pass `variant` to edit it: its SKU can then no longer be changed.
export function VariantFields({ prefix = '', variant, errors }) {
  return (
    <>
      <FormField
        label="SKU" name={`${prefix}sku`} maxLength={40} autoComplete="off" defaultValue={variant?.sku} disabled={Boolean(variant)}
        hint={variant ? 'Cannot be changed' : 'For example TSH-BLU-M. Cannot be changed later'} error={errors[`${prefix}sku`]}
      />
      <FormField label="Variant name" name={`${prefix}name`} maxLength={80} defaultValue={variant?.name} hint="For example Blue / M" error={errors[`${prefix}name`]} />
      <FormField label="Price (₹)" name={`${prefix}price`} inputMode="decimal" autoComplete="off" defaultValue={variant?.price} hint="Including GST, for example 499.00" error={errors[`${prefix}price`]} />
      <AttributeFields prefix={prefix} attributes={variant?.attributes ?? {}} errors={errors} />
    </>
  );
}
