import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ok } from './support/renderApp.jsx';
import { findHeading, listOf, openAs, shirt, shirtRow } from './support/catalogue.js';

const answers = { 'get /products': listOf([shirtRow]), 'get /products/7': ok({ product: shirt }) };
const pages = {
  '/admin/products': 'Products', '/admin/products/new': 'Add product', '/admin/products/7': 'Cotton T-Shirt', '/admin/categories': 'Categories',
};
const forManagers = ['/admin/products/new', '/admin/categories'];

describe('who may open the catalogue pages', () => {
  const cases = ['ADMIN', 'INVENTORY_MANAGER', 'WAREHOUSE_STAFF', 'CUSTOMER'].flatMap((role) =>
    Object.entries(pages).map(([path, title]) => {
      const allowed = role !== 'CUSTOMER' && (role !== 'WAREHOUSE_STAFF' || !forManagers.includes(path));
      return [role, path, allowed ? title : 'Access denied'];
    }));

  it.each(cases)('%s opens %s → %s', async (role, path, title) => {
    const { sent } = openAs(role, path, answers);
    await findHeading(title);
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    // A page that is not allowed must not even ask for its data.
    if (title === 'Access denied') expect([...sent('get /products'), ...sent('get /products/7'), ...sent('get /categories')]).toEqual([]);
  });

  it.each([
    ['ADMIN', ['Dashboard', 'Products', 'Categories', 'Stock', 'Stock history', 'Warehouses', 'Users']],
    ['INVENTORY_MANAGER', ['Dashboard', 'Products', 'Categories', 'Stock', 'Stock history', 'Warehouses']],
    ['WAREHOUSE_STAFF', ['Dashboard', 'Products', 'Stock', 'Stock history']],
  ])('%s has the menu %j', async (role, labels) => {
    openAs(role, '/admin/products', answers);
    const menu = await screen.findByRole('navigation', { name: 'Admin' });
    expect(within(menu).getAllByRole('link').map((link) => link.textContent)).toEqual(labels);
  });
});

describe('warehouse staff can only look', () => {
  it('has no way to add or change anything', async () => {
    openAs('WAREHOUSE_STAFF', '/admin/products/7', answers);
    await findHeading('Cotton T-Shirt');
    expect(screen.getByText('Soft cotton.')).toBeTruthy();
    expect(screen.getByText('SKU TSH-BLU-M')).toBeTruthy();
    const main = within(screen.getByRole('main'));
    for (const role of ['button', 'textbox', 'combobox']) expect(main.queryAllByRole(role), role).toEqual([]);
  });

  it('has no "Add product" link', async () => {
    openAs('WAREHOUSE_STAFF', '/admin/products', answers);
    await screen.findByRole('link', { name: 'Cotton T-Shirt' });
    expect(screen.queryByRole('link', { name: 'Add product' })).toBeNull();
  });

  // The API does not send it to them. This is a second safeguard in case it ever did.
  it('never sees the average cost', async () => {
    openAs('WAREHOUSE_STAFF', '/admin/products/7', answers);
    await findHeading('Cotton T-Shirt');
    expect(document.body.textContent).not.toMatch(/cost|220/i);
  });
  it.each(['ADMIN', 'INVENTORY_MANAGER'])('%s sees the average cost', async (role) => {
    openAs(role, '/admin/products/7', answers);
    await findHeading('Cotton T-Shirt');
    expect(screen.getByText('Average cost: ₹220.50')).toBeTruthy();
    expect(screen.getByText('Average cost: no purchases yet')).toBeTruthy();
  });
});
