import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { currentPath, fail, ok, TIMEOUT } from './support/renderApp.jsx';
import { blue, dialog, findHeading, listOf, noteOf, oldStock, openAs, red, shirt } from './support/catalogue.js';

const section = (name) => within(screen.getByRole('region', { name }));
const [A, B] = ['https://example.com/a.png', 'https://example.com/b.png'];

async function open({ product = shirt, ...answers } = {}) {
  const app = openAs('INVENTORY_MANAGER', '/admin/products/7', { 'get /products/7': ok({ product }), ...answers });
  await findHeading(product.name);
  return app;
}
async function fill(form, values) {
  for (const [label, value] of Object.entries(values)) {
    await userEvent.clear(form.getByLabelText(label));
    if (value) await userEvent.type(form.getByLabelText(label), value);
  }
}

describe('adding a product', () => {
  const values = {
    Name: ' Steel  Bottle ', Description: 'Keeps cold.', SKU: 'btl-1l', 'Variant name': '1 litre', 'Price (₹)': '849.5',
    'Attribute 1': 'capacity', 'Value 1': '1 litre',
  };
  async function submit(answers, changed = {}, category = 'Clothing') {
    const app = openAs('ADMIN', '/admin/products/new', answers);
    await screen.findByLabelText('Name');
    await fill(screen, { ...values, ...changed });
    if (category) await userEvent.selectOptions(screen.getByLabelText('Category'), category);
    await userEvent.click(screen.getByRole('button', { name: 'Add product' }));
    return app;
  }

  it('sends the product with its first variant and opens it', async () => {
    const { sent, store } = await submit({ 'post /products': ok({ product: shirt }, 201), 'get /products/7': ok({ product: shirt }) });
    await findHeading('Cotton T-Shirt');
    expect(currentPath()).toBe('/admin/products/7');
    expect(screen.getByText(/Product added/)).toBeTruthy();
    expect(sent('post /products')).toEqual([{
      categoryId: 1, name: 'Steel Bottle', description: 'Keeps cold.',
      variant: { sku: 'BTL-1L', name: '1 litre', price: '849.50', attributes: { capacity: '1 litre' } },
    }]);
    // Product data stays in the page.
    expect(Object.keys(store.getState())).toEqual(['auth', 'health']);
    expect(JSON.stringify(store.getState())).not.toContain('Cotton');
  });

  it('offers only active categories', async () => {
    openAs('ADMIN', '/admin/products/new');
    const select = await screen.findByLabelText('Category');
    expect(within(select).getAllByRole('option').map((o) => o.textContent)).toEqual(['Choose a category', 'Clothing', 'Books']);
  });

  it('needs an active category first', async () => {
    openAs('ADMIN', '/admin/products/new', { 'get /categories': ok({ categories: [oldStock] }) });
    expect((await screen.findByRole('link', { name: 'Go to categories' })).getAttribute('href')).toBe('/admin/categories');
  });

  it.each([
    ['Name', '', 'Name is required'],
    ['SKU', 'a b', 'SKU must have 3 to 40 letters (A-Z), digits or hyphens'],
    ['Price (₹)', '0', 'Price (₹) must be greater than zero'],
    ['Price (₹)', '1,499', 'Price (₹) must be an amount such as 499.00, at most 9999999.99'],
    ['Value 1', '', 'Value 1 is required'],
  ])('checks %s %j before sending', async (label, value, note) => {
    const { sent } = await submit({}, { [label]: value });
    expect(noteOf(screen.getByLabelText(label))).toBe(note);
    expect(sent('post /products')).toEqual([]);
  });

  it('needs a category', async () => {
    const { sent } = await submit({}, {}, null);
    expect(noteOf(screen.getByLabelText('Category'))).toBe('Category is required');
    expect(sent('post /products')).toEqual([]);
  });

  it.each([
    [fail(409, 'SKU_TAKEN'), 'SKU', 'SKU is already in use'],
    [fail(400, 'INVALID_CATEGORY'), 'Category', 'Category must be an active category'],
    [fail(400, 'VALIDATION_ERROR', { details: [{ field: 'variant.price', message: 'is wrong' }] }), 'Price (₹)', 'Price (₹) is wrong'],
  ])('shows API errors at their input', async (answer, label, note) => {
    await submit({ 'post /products': answer });
    await screen.findByRole('alert');
    expect(noteOf(screen.getByLabelText(label))).toBe(note);
    expect(screen.getByLabelText('SKU').value).toBe('btl-1l');
  });

  it('after a timeout it says that the product may have been saved', async () => {
    await submit({ 'post /products': TIMEOUT });
    expect((await screen.findByRole('alert')).textContent).toContain('may still have worked');
  });
});

describe('product details', () => {
  it('sends only what changed', async () => {
    const { sent } = await open({ 'patch /products/7': ok({ product: { ...shirt, name: 'Polo' } }) });
    await screen.findByLabelText('Name');
    await fill(section('Details'), { Name: 'Polo' });
    await userEvent.click(screen.getByRole('button', { name: 'Save details' }));
    await findHeading('Polo');
    expect(sent('patch /products/7')).toEqual([{ name: 'Polo' }]);
    expect(screen.getByText('Product saved.')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Save details' }));
    await screen.findByText('Nothing to save.');
    expect(sent('patch /products/7')).toHaveLength(1);
  });

  it('a product may stay in its inactive category', async () => {
    const product = { ...shirt, categoryId: 3, category: { id: 3, name: 'Old stock', isActive: false } };
    await open({ product });
    expect((await screen.findByLabelText('Category')).value).toBe('3');
    expect(screen.getByText(/its category is inactive/)).toBeTruthy();
  });

  it('is deleted after asking, and the list says so', async () => {
    const { sent } = await open({ 'delete /products/7': ok(null), 'get /products': listOf([]) });
    await userEvent.click(screen.getByRole('button', { name: 'Delete Cotton T-Shirt' }));
    expect(sent('delete /products/7')).toHaveLength(0);
    await userEvent.click(dialog().getByRole('button', { name: 'Delete' }));
    await findHeading('Products');
    expect(screen.getByText('Product deleted.')).toBeTruthy();
  });

  it('in use: explains why and offers to deactivate it', async () => {
    const message = 'This product is used in customer carts, so it cannot be deleted. Deactivate it instead.';
    const { sent } = await open({
      'delete /products/7': fail(409, 'PRODUCT_IN_USE', { message }), 'patch /products/7': ok({ product: { ...shirt, isActive: false } }),
    });
    await userEvent.click(screen.getByRole('button', { name: 'Delete Cotton T-Shirt' }));
    await userEvent.click(dialog().getByRole('button', { name: 'Delete' }));
    expect((await dialog().findByRole('alert')).textContent).toBe(message);
    await userEvent.click(dialog().getByRole('button', { name: 'Deactivate instead' }));
    await screen.findByText('Product deactivated.');
    expect(sent('patch /products/7')).toEqual([{ isActive: false }]);
    expect(screen.getByRole('button', { name: 'Activate Cotton T-Shirt' })).toBeTruthy();
  });

  it.each(['abc', '..%2Fusers', '0', '7%3Fx=1'])('/admin/products/%s asks the API nothing', async (id) => {
    openAs('ADMIN', `/admin/products/${id}`);
    await findHeading('Product not found'); // any request would fail the test
  });

  it('an unknown product is not found', async () => {
    openAs('ADMIN', '/admin/products/99', { 'get /products/99': fail(404, 'PRODUCT_NOT_FOUND') });
    await findHeading('Product not found');
  });
});

describe('variants', () => {
  it('adds a variant', async () => {
    const green = { ...blue, id: 13, sku: 'TSH-GRN', name: 'Green' };
    const { sent } = await open({ 'post /products/7/variants': ok({ variant: green }, 201) });
    await userEvent.click(section('Variants').getByRole('button', { name: 'Add variant' }));
    await fill(dialog(), { SKU: 'tsh-grn', 'Variant name': 'Green', 'Price (₹)': '499', 'Attribute 1': 'color', 'Value 1': 'Green' });
    await userEvent.click(dialog().getByRole('button', { name: 'Add attribute' }));
    await fill(dialog(), { 'Attribute 2': 'Color', 'Value 2': 'x' });
    await userEvent.click(dialog().getByRole('button', { name: 'Add variant' }));
    expect(noteOf(dialog().getByLabelText('Attribute 2'))).toBe('Attribute 2 is used twice');
    await userEvent.click(dialog().getByRole('button', { name: 'Remove attribute 2' }));
    await userEvent.click(dialog().getByRole('button', { name: 'Add variant' }));
    await screen.findByText('SKU TSH-GRN');
    expect(sent('post /products/7/variants')).toEqual([{ sku: 'TSH-GRN', name: 'Green', price: '499.00', attributes: { color: 'Green' } }]);
  });

  it('edits only what changed, and never the SKU', async () => {
    const { sent } = await open({ 'patch /products/7/variants/11': ok({ variant: { ...blue, price: '549.00' } }) });
    await userEvent.click(screen.getByRole('button', { name: 'Edit Blue / M' }));
    expect(dialog().getByLabelText('SKU').disabled).toBe(true);
    await fill(dialog(), { 'Price (₹)': '549' });
    await userEvent.click(dialog().getByRole('button', { name: 'Save variant' }));
    await screen.findByText('₹549.00');
    expect(sent('patch /products/7/variants/11')).toEqual([{ price: '549.00' }]);
  });

  it('shows duplicate attributes in the dialog', async () => {
    const message = 'Variant TSH-RED-M of this product already has these attributes';
    await open({ 'patch /products/7/variants/11': fail(409, 'DUPLICATE_VARIANT', { message }) });
    await userEvent.click(screen.getByRole('button', { name: 'Edit Blue / M' }));
    await fill(dialog(), { 'Value 1': 'Red' });
    await userEvent.click(dialog().getByRole('button', { name: 'Save variant' }));
    expect((await dialog().findByRole('alert')).textContent).toBe(message);
  });

  it('deletes a variant, and the last one can only be deactivated', async () => {
    const { answers, sent } = await open({ 'delete /products/7/variants/12': ok(null), 'patch /products/7/variants/11': ok({ variant: { ...blue, isActive: false } }) });
    await userEvent.click(screen.getByRole('button', { name: 'Delete Red / M' }));
    await userEvent.click(dialog().getByRole('button', { name: 'Delete' }));
    await screen.findByText('Variant deleted.');
    expect(screen.queryByText(`SKU ${red.sku}`)).toBeNull();
    answers['delete /products/7/variants/11'] = fail(409, 'LAST_VARIANT', { message: 'A product needs at least one variant.' });
    await userEvent.click(screen.getByRole('button', { name: 'Delete Blue / M' }));
    await userEvent.click(dialog().getByRole('button', { name: 'Delete' }));
    await userEvent.click(await dialog().findByRole('button', { name: 'Deactivate instead' }));
    await screen.findByText('Variant deactivated.');
    expect(sent('patch /products/7/variants/11')).toEqual([{ isActive: false }]);
  });
});

describe('images', () => {
  const withImages = { ...shirt, images: [A, B] };
  const add = async (url) => {
    await userEvent.type(section('Images').getByLabelText('Image address'), url);
    await userEvent.click(section('Images').getByRole('button', { name: 'Add image' }));
  };

  it('adds an image at the end of the list', async () => {
    const { sent } = await open({ product: { ...shirt, images: [A] }, 'put /products/7/images': ok({ product: withImages }) });
    await add(B);
    await screen.findByText('Image added.');
    expect(sent('put /products/7/images')).toEqual([{ images: [A, B] }]);
    expect(section('Images').getByLabelText('Image address').value).toBe('');
  });

  it.each([
    ['http://example.com/c.png', 'must be a full address that starts with https://'],
    ['https:example.com/c.png', 'must be a full address that starts with https://'],
    ['javascript:alert(1)', 'must be a full address that starts with https://'],
    ['https://user:secret@example.com/c.png', 'must not contain a user name or password'],
    [A, 'is already in the list'],
  ])('does not send %s', async (url, note) => {
    const { sent } = await open({ product: withImages });
    await add(url);
    expect(noteOf(section('Images').getByLabelText('Image address'))).toBe(`Image address ${note}`);
    expect(sent('put /products/7/images')).toEqual([]);
  });

  it('shows what the API says about the new image at the input', async () => {
    const details = [{ field: 'images.2', message: 'is not a valid URL' }];
    await open({ product: withImages, 'put /products/7/images': fail(400, 'VALIDATION_ERROR', { details }) });
    await add('https://example.com/c.png');
    await section('Images').findByRole('alert');
    expect(noteOf(section('Images').getByLabelText('Image address'))).toBe('Image address is not a valid URL');
  });

  it('changes the main image, and removes one after asking', async () => {
    const { sent } = await open({ product: withImages, 'put /products/7/images': (body) => ok({ product: { ...shirt, images: body.images } }) });
    await userEvent.click(screen.getByRole('button', { name: 'Make image 2 the main image' }));
    await screen.findByText('Main image changed.');
    await userEvent.click(screen.getByRole('button', { name: 'Remove image 1' }));
    expect(sent('put /products/7/images')).toEqual([{ images: [B, A] }]);
    await userEvent.click(dialog().getByRole('button', { name: 'Remove' }));
    await screen.findByText('Image removed.');
    expect(sent('put /products/7/images')[1]).toEqual({ images: [A] });
  });

  it('a full list has no input for more', async () => {
    await open({ product: { ...shirt, images: Array.from({ length: 6 }, (_, i) => `https://example.com/${i}.png`) } });
    expect(section('Images').queryByLabelText('Image address')).toBeNull();
    expect(section('Images').getByText('A product can have at most 6 images.')).toBeTruthy();
  });
});
