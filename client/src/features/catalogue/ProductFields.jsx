import { FormField } from '../../components/FormField.jsx';

// `categories` are the ones to choose from. A product may stay in its category after that
// was deactivated, but cannot be moved into an inactive one.
export function ProductFields({ product, categories, errors }) {
  const choices = categories.filter(({ id, isActive }) => isActive || id === product?.categoryId);
  return (
    <>
      <FormField label="Name" name="name" maxLength={120} defaultValue={product?.name} error={errors.name} />
      <FormField as="select" label="Category" name="categoryId" defaultValue={product?.categoryId ?? ''} error={errors.categoryId}>
        {!product && <option value="">Choose a category</option>}
        {choices.map(({ id, name, isActive }) => (
          <option key={id} value={id}>{isActive ? name : `${name} (inactive)`}</option>
        ))}
      </FormField>
      <FormField as="textarea" label="Description" name="description" rows={4} maxLength={5000} defaultValue={product?.description} error={errors.description} />
    </>
  );
}
