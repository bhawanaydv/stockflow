import { fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { readFilters, toQuery } from '../src/features/catalogue/productFilters.js';
import { currentPath, fail, ok } from './support/renderApp.jsx';
import { findHeading, listOf, openAs, shirt, shirtRow } from './support/catalogue.js';

const mug = { ...shirtRow, id: 8, name: 'Mug', minPrice: '249.00', maxPrice: '249.00' };
const open = (path, answers) => openAs('ADMIN', path, answers);
const link = (name) => screen.findByRole('link', { name });

describe('product list', () => {
  it('shows products with their price range', async () => {
    open('/admin/products', { 'get /products': listOf([shirtRow, mug]) });
    expect((await link('Cotton T-Shirt')).getAttribute('href')).toBe('/admin/products/7');
    expect(screen.getAllByText('₹499.00 – ₹1,499.00').length).toBeGreaterThan(0);
    expect(screen.getAllByText('₹249.00').length).toBeGreaterThan(0);
    expect(screen.getByText('2 products')).toBeTruthy();
  });

  it('says why an active product is not for sale', async () => {
    open('/admin/products', { 'get /products': listOf([{ ...mug, category: { ...mug.category, isActive: false } }]) });
    await screen.findByText('Category inactive');
  });

  it('takes search, filters, sorting and page from the address', async () => {
    const query = '?search=mug&categoryId=2&isActive=false&sort=name&page=2';
    const { sent } = open(`/admin/products${query}`, { [`get /products${query}`]: listOf([mug], { page: 2, total: 21 }) });
    await link('Mug');
    expect(sent(`get /products${query}`).length).toBeGreaterThan(0);
    await screen.findByRole('option', { name: 'Books' });
    expect(screen.getByLabelText('Name or SKU').value).toBe('mug');
    expect(screen.getByLabelText('Category').value).toBe('2');
    expect(screen.getByLabelText('Status').value).toBe('false');
    expect(screen.getByLabelText('Sort by').value).toBe('name');
  });

  it('a new search or filter changes the address and starts at page 1', async () => {
    open('/admin/products?page=3', {
      'get /products?page=3': listOf([shirtRow], { page: 3, total: 60 }),
      'get /products?search=mug+%26+cup': listOf([mug]),
      'get /products?search=mug+%26+cup&isActive=true': listOf([]),
    });
    await link('Cotton T-Shirt');
    await userEvent.type(screen.getByLabelText('Name or SKU'), ' mug & cup{Enter}');
    await link('Mug');
    expect(currentPath()).toBe('/admin/products?search=mug+%26+cup');
    await userEvent.selectOptions(screen.getByLabelText('Status'), 'Active');
    await screen.findByText('No product matches these filters.');
    expect(currentPath()).toBe('/admin/products?search=mug+%26+cup&isActive=true');
  });

  it('clearing the filters also empties the search input and keeps the sorting', async () => {
    open('/admin/products?search=zzz&sort=name', { 'get /products?search=zzz&sort=name': listOf([]), 'get /products?sort=name': listOf([mug]) });
    await userEvent.click(await link('Clear filters'));
    await link('Mug');
    expect(screen.getByLabelText('Name or SKU').value).toBe('');
    expect(currentPath()).toBe('/admin/products?sort=name');
  });

  it('pages keep the filters', async () => {
    open('/admin/products?search=a', {
      'get /products?search=a': listOf([shirtRow], { total: 45 }), 'get /products?search=a&page=2': listOf([mug], { page: 2, total: 45 }),
    });
    await screen.findByText('Page 1 of 3');
    expect(screen.queryByRole('link', { name: 'Previous' })).toBeNull();
    await userEvent.click(await link('Next'));
    await screen.findByText('Page 2 of 3');
    expect(currentPath()).toBe('/admin/products?search=a&page=2');
  });

  it('a page after the last one links to the first', async () => {
    open('/admin/products?page=9', { 'get /products?page=9': listOf([], { page: 9, total: 3 }) });
    expect((await link('Go to the first page')).getAttribute('href')).toBe('/admin/products');
  });

  it('a slow answer to an old search does not replace the new one', async () => {
    let answerOld;
    open('/admin/products', {
      'get /products': listOf([]),
      'get /products?search=old': new Promise((resolve) => { answerOld = resolve; }),
      'get /products?search=new': listOf([mug]),
    });
    const input = await screen.findByLabelText('Name or SKU');
    await userEvent.type(input, 'old{Enter}');
    await userEvent.clear(input);
    await userEvent.type(input, 'new{Enter}');
    await link('Mug');
    answerOld(listOf([shirtRow]));
    await new Promise((resolve) => { setTimeout(resolve, 20); });
    expect(screen.queryByRole('link', { name: 'Cotton T-Shirt' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Mug' })).toBeTruthy();
  });

  it('an error hides the old rows and offers a retry', async () => {
    const { answers } = open('/admin/products', { 'get /products': fail(503, 'SERVICE_UNAVAILABLE', { message: 'Please try again in a moment' }) });
    await screen.findByText('Please try again in a moment');
    answers['get /products'] = listOf([mug]);
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await link('Mug');
  });

  it('works without the categories', async () => {
    open('/admin/products', { 'get /products': listOf([mug]), 'get /categories': fail(500, 'INTERNAL_ERROR') });
    await link('Mug');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('opening a product and going back keeps the filters', async () => {
    open('/admin/products?search=cotton', { 'get /products?search=cotton': listOf([shirtRow]), 'get /products/7': ok({ product: shirt }) });
    await userEvent.click(await link('Cotton T-Shirt'));
    await findHeading('Cotton T-Shirt');
    await userEvent.click(await link('Back to products'));
    await waitFor(() => expect(currentPath()).toBe('/admin/products?search=cotton'));
  });

  it('shows a placeholder when an image is missing or does not load', async () => {
    open('/admin/products', { 'get /products': listOf([mug, { ...shirtRow, imageUrl: 'https://example.com/a.png' }]) });
    await link('Mug');
    expect(screen.getAllByText('No image')).toHaveLength(1);
    const image = document.querySelector('img');
    expect(image.getAttribute('referrerpolicy')).toBe('no-referrer');
    fireEvent.error(image);
    expect(screen.getAllByText('No image')).toHaveLength(2);
  });
});

describe('filters in the address', () => {
  it.each([
    ['?page=0', ''], ['?page=-1', ''], ['?page=abc', ''], ['?page=2', '?page=2'], ['?sort=averageCost', ''],
    ['?categoryId=1;drop', ''], ['?isActive=maybe', ''], ['?search=%20%20', ''], ['?other=1', ''], ['?page=999999999', '?page=100000'],
  ])('%s is read as %j', (address, query) => {
    expect(toQuery(readFilters(new URLSearchParams(address)))).toBe(query);
  });
});
