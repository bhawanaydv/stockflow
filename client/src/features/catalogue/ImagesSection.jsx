import { useState } from 'react';
import { Form } from '../../components/Form.jsx';
import { FormField } from '../../components/FormField.jsx';
import { Modal } from '../../components/Modal.jsx';
import { dangerButton, plainButton, plainDangerButton } from '../../components/styles.js';
import { request } from '../../services/api.js';
import { ApiError } from '../../services/apiError.js';
import { ProductImage } from './ProductImage.jsx';
import { checkImageUrl, MAX_IMAGES } from './validation.js';

// onChange(product, message) receives the product after every saved change.
export function ImagesSection({ product, canManage, onChange }) {
  const [removing, setRemoving] = useState(null); // the URL that the dialog asks about
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const { images } = product;

  // The API always replaces the whole list. The first image is the main one.
  async function save(urls, message) {
    const answer = await request('put', `/products/${product.id}/images`, { images: urls });
    onChange(answer.product, message);
  }

  async function run(action) {
    setSending(true);
    setError('');
    try {
      await action();
      setRemoving(null);
    } catch (err) {
      setError(err.message);
    } finally {
      setSending(false);
    }
  }

  function validate({ url }) {
    const message = checkImageUrl(url) ?? (images.includes(new URL(url.trim()).href) ? 'is already in the list' : undefined);
    return message ? { url: message } : {};
  }

  async function add({ url }) {
    try {
      await save([...images, url.trim()], 'Image added.');
    } catch (err) {
      // The API names the place in the list, for example "images.2". Here there is one input.
      const message = err.fields?.[`images.${images.length}`];
      throw message ? new ApiError(err.code, err.message, { fields: { url: message } }) : err;
    }
  }

  return (
    <section aria-label="Images" className="mt-6 rounded-lg border border-slate-200 bg-white p-5 sm:p-6">
      <h2 className="text-lg font-semibold text-slate-900">Images</h2>
      {images.length === 0 && <p className="mt-2 text-slate-600">No images yet.</p>}
      {error && !removing && <p role="alert" className="mt-4 rounded-md bg-red-50 px-3 py-2 text-sm text-red-800">{error}</p>}
      <ul className="mt-4 flex flex-wrap gap-4">
        {images.map((url, i) => (
          <li key={url} className="w-32">
            <ProductImage url={url} alt={`${product.name}, image ${i + 1}`} className="h-32 w-32" />
            {i === 0 && <p className="mt-1 text-sm text-slate-600">Main image</p>}
            {canManage && (
              <div className="mt-2 flex flex-col gap-2">
                {i > 0 && (
                  <button
                    type="button" disabled={sending} aria-label={`Make image ${i + 1} the main image`} className={plainButton}
                    onClick={() => run(() => save([url, ...images.filter((other) => other !== url)], 'Main image changed.'))}
                  >
                    Make main
                  </button>
                )}
                <button
                  type="button" disabled={sending} aria-label={`Remove image ${i + 1}`} className={plainDangerButton}
                  onClick={() => { setError(''); setRemoving(url); }}
                >
                  Remove
                </button>
              </div>
            )}
          </li>
        ))}
      </ul>

      {canManage && images.length >= MAX_IMAGES && <p className="mt-4 text-sm text-slate-600">A product can have at most {MAX_IMAGES} images.</p>}
      {canManage && images.length < MAX_IMAGES && (
        <div className="max-w-md">
          <Form submitLabel="Add image" validate={validate} onSubmit={add} resetOnSuccess>
            {(errors) => (
              <FormField
                label="Image address" name="url" type="url" maxLength={2048} autoComplete="off" placeholder="https://"
                hint="Use a public link. Everyone who sees the product can see it, so it must not contain an access key" error={errors.url}
              />
            )}
          </Form>
        </div>
      )}

      {removing && (
        <Modal title="Remove this image?" locked={sending} onClose={() => setRemoving(null)}>
          <p className="mt-2 text-slate-600">It is removed from this product only. You can add its address again later.</p>
          {error && <p role="alert" className="mt-4 rounded-md bg-red-50 px-3 py-2 text-sm text-red-800">{error}</p>}
          <div className="mt-6 flex flex-wrap justify-end gap-3">
            <button type="button" disabled={sending} onClick={() => setRemoving(null)} className={plainButton}>Cancel</button>
            <button
              type="button" disabled={sending} className={dangerButton}
              onClick={() => run(() => save(images.filter((url) => url !== removing), 'Image removed.'))}
            >
              Remove
            </button>
          </div>
        </Modal>
      )}
    </section>
  );
}
