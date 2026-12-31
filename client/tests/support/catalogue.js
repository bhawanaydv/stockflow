import { screen, within } from '@testing-library/react';
import { makeUser, ok, renderApp } from './renderApp.jsx';

export const clothing = { id: 1, name: 'Clothing', slug: 'clothing', isActive: true, productCount: 2 };
export const books = { id: 2, name: 'Books', slug: 'books', isActive: true, productCount: 0 };
export const oldStock = { id: 3, name: 'Old stock', slug: 'old-stock', isActive: false, productCount: 1 };

export const blue = {
  id: 11, sku: 'TSH-BLU-M', name: 'Blue / M', attributes: { color: 'Blue', packSize: 10 }, price: '499.00',
  isActive: true, averageCost: '220.5000',
};
export const red = { ...blue, id: 12, sku: 'TSH-RED-M', name: 'Red / M', attributes: { color: 'Red' }, averageCost: '0.0000' };

export const shirt = {
  id: 7, name: 'Cotton T-Shirt', slug: 'cotton-t-shirt', description: 'Soft cotton.', isActive: true, categoryId: 1,
  category: { id: 1, name: 'Clothing', isActive: true }, images: [], variants: [blue, red],
};
export const shirtRow = {
  id: 7, name: 'Cotton T-Shirt', slug: 'cotton-t-shirt', isActive: true, category: shirt.category,
  imageUrl: null, variantCount: 2, minPrice: '499.00', maxPrice: '1499.00',
};
export const listOf = (products, values) => ok({ products, page: 1, pageSize: 20, total: products.length, ...values });

// Opens a page as staff. The categories are answered unless the test says otherwise.
export function openAs(role, path, answers) {
  return renderApp({
    path, user: makeUser({ role }),
    answers: { 'get /categories': ok({ categories: [clothing, books, oldStock] }), ...answers },
  });
}

export const findHeading = (name) => screen.findByRole('heading', { level: 1, name });
export const dialog = () => within(screen.getByRole('dialog'));
export const noteOf = (input) => document.getElementById(input.getAttribute('aria-describedby')).textContent;
