import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { fail, NETWORK_ERROR, ok, SESSION_ENDED } from './support/renderApp.jsx';
import { books, clothing, dialog, findHeading, noteOf, oldStock, openAs } from './support/catalogue.js';

const open = async (answers) => {
  const app = openAs('ADMIN', '/admin/categories', answers);
  await findHeading('Categories');
  return app;
};
const click = async (name) => userEvent.click(await screen.findByRole('button', { name }));
const inUse = fail(409, 'CATEGORY_IN_USE', { message: 'This category has products, so it cannot be deleted.' });

describe('categories page', () => {
  it('lists categories, their status and a link to their products', async () => {
    await open();
    const link = await screen.findByRole('link', { name: 'Products in Clothing' });
    expect(link.getAttribute('href')).toBe('/admin/products?categoryId=1');
    expect(screen.getByRole('heading', { name: /Old stock/ }).textContent).toContain('Inactive');
  });

  it('says that it is loading, and that there are none', async () => {
    let answer;
    await open({ 'get /categories': new Promise((resolve) => { answer = resolve; }) });
    expect(screen.getByText('Loading…')).toBeTruthy();
    answer(ok({ categories: [] }));
    await screen.findByText(/No categories yet/);
  });

  it('offers a retry when loading fails', async () => {
    const { answers } = await open({ 'get /categories': NETWORK_ERROR });
    await screen.findByText(/Could not reach the server/);
    answers['get /categories'] = ok({ categories: [books] });
    await click('Try again');
    await screen.findByRole('heading', { name: /Books/ });
  });

  it('adds a category and loads the list again', async () => {
    const { sent, answers } = await open({ 'post /categories': ok({ category: books }, 201) });
    await click('Add category');
    await userEvent.type(dialog().getByLabelText('Name'), '  Home   Decor ');
    answers['get /categories'] = ok({ categories: [{ ...books, name: 'Home Decor' }] });
    await userEvent.click(dialog().getByRole('button', { name: 'Add category' }));
    await screen.findByRole('heading', { name: /Home Decor/ });
    expect(sent('post /categories')).toEqual([{ name: 'Home Decor' }]);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByText('Category added.')).toBeTruthy();
  });

  it.each([['', 'Name is required'], ['टी-शर्ट', 'Name must contain an English letter or a digit']])(
    'does not send the name %j', async (name, note) => {
      const { sent } = await open();
      await click('Add category');
      if (name) await userEvent.type(dialog().getByLabelText('Name'), name);
      await userEvent.click(dialog().getByRole('button', { name: 'Add category' }));
      expect(noteOf(dialog().getByLabelText('Name'))).toBe(note);
      expect(sent('post /categories')).toEqual([]);
    },
  );

  it('shows a name that is taken next to the input and keeps what was typed', async () => {
    await open({ 'patch /categories/2': fail(409, 'CATEGORY_TAKEN') });
    await click('Rename Books');
    await userEvent.clear(dialog().getByLabelText('Name'));
    await userEvent.type(dialog().getByLabelText('Name'), 'Clothing');
    await userEvent.click(dialog().getByRole('button', { name: 'Save name' }));
    await dialog().findByRole('alert');
    expect(noteOf(dialog().getByLabelText('Name'))).toBe('Name is already used by another category');
    expect(dialog().getByLabelText('Name').value).toBe('Clothing');
  });

  it('an unchanged name is not sent', async () => {
    const { sent } = await open();
    await click('Rename Books');
    await userEvent.click(dialog().getByRole('button', { name: 'Save name' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(sent('patch /categories/2')).toEqual([]);
  });

  it('deletes only after asking', async () => {
    const { sent } = await open({ 'delete /categories/2': ok(null) });
    await click('Delete Books');
    await userEvent.click(dialog().getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(sent('delete /categories/2')).toHaveLength(0);
    await click('Delete Books');
    await userEvent.click(dialog().getByRole('button', { name: 'Delete' }));
    await screen.findByText('Category deleted.');
    expect(sent('delete /categories/2')).toHaveLength(1);
  });

  it('a category in use offers to deactivate it instead', async () => {
    const { sent } = await open({ 'delete /categories/1': inUse, 'patch /categories/1': ok({ category: clothing }) });
    await click('Delete Clothing');
    await userEvent.click(dialog().getByRole('button', { name: 'Delete' }));
    expect((await dialog().findByRole('alert')).textContent).toBe('This category has products, so it cannot be deleted.');
    expect(dialog().queryByRole('button', { name: 'Delete' })).toBeNull();
    expect(sent('patch /categories/1')).toEqual([]); // never without asking
    await userEvent.click(dialog().getByRole('button', { name: 'Deactivate instead' }));
    await screen.findByText('Category deactivated.');
    expect(sent('patch /categories/1')).toEqual([{ isActive: false }]);
  });

  it('an inactive category in use can only be closed', async () => {
    await open({ [`delete /categories/${oldStock.id}`]: inUse });
    await click('Delete Old stock');
    await userEvent.click(dialog().getByRole('button', { name: 'Delete' }));
    await dialog().findByText(/already inactive/);
    expect(dialog().getAllByRole('button').map((button) => button.textContent)).toEqual(['Close']);
  });

  it('other errors stay in the dialog, and it can be tried again', async () => {
    const { answers, sent } = await open({ 'patch /categories/3': fail(500, 'INTERNAL_ERROR', { message: 'Something went wrong' }) });
    await click('Activate Old stock');
    await userEvent.click(dialog().getByRole('button', { name: 'Activate' }));
    expect((await dialog().findByRole('alert')).textContent).toBe('Something went wrong');
    answers['patch /categories/3'] = ok({ category: oldStock });
    await userEvent.click(dialog().getByRole('button', { name: 'Activate' }));
    await screen.findByText('Category activated.');
    expect(sent('patch /categories/3')).toEqual([{ isActive: true }, { isActive: true }]);
  });

  it('an ended session leads to the login page', async () => {
    await open({ 'delete /categories/2': SESSION_ENDED });
    await click('Delete Books');
    await userEvent.click(dialog().getByRole('button', { name: 'Delete' }));
    await findHeading('Login');
  });
});
