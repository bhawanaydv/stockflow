import { Form } from '../../components/Form.jsx';
import { FormField } from '../../components/FormField.jsx';
import { Modal } from '../../components/Modal.jsx';
import { plainButton } from '../../components/styles.js';
import { request } from '../../services/api.js';
import { checkThreshold } from './validation.js';

export function ThresholdDialog({ row, onDone, onClose }) {
  async function save(values) {
    const reorderThreshold = Number(values.reorderThreshold);
    if (reorderThreshold !== row.reorderThreshold) await request('patch', `/inventory/${row.id}`, { reorderThreshold });
    onDone('Low-stock level saved.');
  }
  return (
    <Modal title={`Low-stock level: ${row.variant.sku}`} onClose={() => onClose()}>
      <p className="mt-1 text-sm wrap-anywhere text-slate-600">{row.variant.name} · {row.warehouse.code} – {row.warehouse.name}</p>
      <Form submitLabel="Save level" validate={checkThreshold} onSubmit={save}>
        {(errors) => (
          <FormField
            label="Low-stock level" name="reorderThreshold" inputMode="numeric" maxLength={7} autoComplete="off"
            defaultValue={row.reorderThreshold} error={errors.reorderThreshold}
            hint="Stock is low when fewer units than this are available. 0 means never."
          />
        )}
      </Form>
      <button type="button" onClick={() => onClose()} className={`mt-3 w-full ${plainButton}`}>Cancel</button>
    </Modal>
  );
}
