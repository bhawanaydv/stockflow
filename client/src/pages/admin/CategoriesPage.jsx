import { useState } from 'react';
import { Link } from 'react-router';
import { Form } from '../../components/Form.jsx';
import { FormField } from '../../components/FormField.jsx';
import { Modal } from '../../components/Modal.jsx';
import { LoadError, Loading, Notice, StatusBadge } from '../../components/PageState.jsx';
import { plainButton, primaryButton, textLink } from '../../components/styles.js';
import { ItemActions } from '../../features/catalogue/ItemActions.jsx';
import { checkName, cleanLine } from '../../features/catalogue/validation.js';
import { useApi } from '../../hooks/useApi.js';
import { request } from '../../services/api.js';

const OFF_NOTE = 'Its products will no longer be for sale. Nothing is deleted, and you can activate it again.';

const validate = ({ name }) => {
  const message = checkName(name);
  return message ? { name: message } : {};
};

export function CategoriesPage() {
  const { data, error, reload } = useApi('/categories');
  const [editing, setEditing] = useState(null); // null, 'new' or a category
  const [notice, setNotice] = useState('');
  const isNew = editing === 'new';

  function finish(message) {
    setNotice(message);
    reload();
  }

  async function save(values) {
    const name = cleanLine(values.name);
    if (isNew) await request('post', '/categories', { name });
    else if (name !== editing.name) await request('patch', `/categories/${editing.id}`, { name });
    setEditing(null);
    finish(isNew ? 'Category added.' : 'Category saved.');
  }

  async function setActive(id, isActive) {
    await request('patch', `/categories/${id}`, { isActive });
    finish(isActive ? 'Category activated.' : 'Category deactivated.');
  }

  async function remove(id) {
    await request('delete', `/categories/${id}`);
    finish('Category deleted.');
  }

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-slate-900">Categories</h1>
        <button type="button" onClick={() => setEditing('new')} className={primaryButton}>Add category</button>
      </div>
      <Notice>{notice}</Notice>

      {error && <LoadError error={error} onRetry={reload} />}
      {!data && !error && <Loading />}
      {data?.categories.length === 0 && <p className="mt-6 text-slate-600">No categories yet. Add the first one.</p>}
      {data?.categories.length > 0 && (
        <ul className="mt-6 divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white">
          {data.categories.map((category) => (
            <li key={category.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
              <div className="min-w-0">
                <h2 className="font-medium break-words text-slate-900">{category.name} <StatusBadge isActive={category.isActive} /></h2>
                <p className="mt-1 text-sm text-slate-600">
                  <Link to={`/admin/products?categoryId=${category.id}`} aria-label={`Products in ${category.name}`} className={textLink}>
                    {category.productCount === 1 ? '1 product' : `${category.productCount} products`}
                  </Link>
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button type="button" aria-label={`Rename ${category.name}`} onClick={() => setEditing(category)} className={plainButton}>Rename</button>
                <ItemActions
                  kind="category" name={category.name} isActive={category.isActive} offNote={OFF_NOTE}
                  onSetActive={(isActive) => setActive(category.id, isActive)}
                  onDelete={() => remove(category.id)}
                />
              </div>
            </li>
          ))}
        </ul>
      )}

      {editing && (
        <Modal title={isNew ? 'Add category' : `Rename ${editing.name}`} onClose={() => setEditing(null)}>
          <Form submitLabel={isNew ? 'Add category' : 'Save name'} validate={validate} onSubmit={save}>
            {(errors) => (
              <FormField label="Name" name="name" maxLength={60} autoComplete="off" defaultValue={isNew ? '' : editing.name} error={errors.name} />
            )}
          </Form>
          <button type="button" onClick={() => setEditing(null)} className={`mt-3 w-full ${plainButton}`}>Cancel</button>
        </Modal>
      )}
    </>
  );
}
