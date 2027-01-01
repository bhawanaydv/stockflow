import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { dialog, findHeading, noteOf } from './support/catalogue.js';
import { closed, delhi, kiran, me, meena, openAs, ravi, userList } from './support/people.js';
import { currentPath, fail, NETWORK_ERROR, ok, TIMEOUT } from './support/renderApp.jsx';

const PASSWORD = ' temp-pass-1 '; // spaces belong to a password
const open = async (answers, query = '') => {
  const app = openAs('ADMIN', `/admin/users${query}`, answers);
  await findHeading('Users');
  return app;
};
const click = async (name) => userEvent.click(await screen.findByRole('button', { name }));
const clickInDialog = (name) => userEvent.click(dialog().getByRole('button', { name }));
const type = (label, value) => userEvent.type(dialog().getByLabelText(label), value);
const choose = (label, option) => userEvent.selectOptions(dialog().getByLabelText(label), option);
const row = async (name) => within((await screen.findByRole('heading', { name: new RegExp(name) })).closest('li'));
const buttonsOf = async (name) => (await row(name)).queryAllByRole('button').map((button) => button.textContent);

describe('user list', () => {
  it('shows role, warehouse and status', async () => {
    await open({ 'get /users': userList([me, { ...ravi, mustChangePassword: true }, { ...meena, isActive: false }]) });
    await screen.findByText('Warehouse Staff · DEL – Delhi Warehouse');
    expect((await row('Ravi')).getByText('Has a temporary password')).toBeTruthy();
    expect((await row('Meena')).getByText('meena@example.com · 9876543210')).toBeTruthy();
    expect((await row('Meena')).getByText('Inactive')).toBeTruthy();
    expect(screen.getByText('3 users')).toBeTruthy();
  });

  it('offers only what the API allows for each account', async () => {
    await open();
    expect(await buttonsOf('Ravi')).toEqual(['Change access', 'Reset password', 'Deactivate']);
    expect(await buttonsOf('Kiran')).toEqual(['Deactivate']); // a customer
    expect(await buttonsOf('Asha')).toEqual([]); // my own account
    expect((await row('Asha')).getByRole('link', { name: 'My account' })).toBeTruthy();
  });

  it('keeps search, role, status and page in the address', async () => {
    await open({
      'get /users?page=2': userList([ravi], { page: 2, total: 40 }),
      'get /users?search=ravi%40x': userList([ravi]),
      'get /users?search=ravi%40x&role=ADMIN': userList([]),
    }, '?page=2');
    await userEvent.type(await screen.findByLabelText('Name or email'), 'ravi@x{Enter}');
    await screen.findByText('1 user');
    await userEvent.selectOptions(screen.getByLabelText('Role'), 'Admin');
    await screen.findByText('No user matches these filters.');
    expect(currentPath()).toBe('/admin/users?search=ravi%40x&role=ADMIN');
    await userEvent.click(screen.getByRole('link', { name: 'Clear filters' }));
    await screen.findByText('4 users');
    expect(screen.getByLabelText('Name or email').value).toBe('');
  });

  it('ignores invalid filters in the address', async () => {
    const { sent } = await open({}, '?role=constructor&isActive=maybe&page=-1');
    await screen.findByText('4 users');
    expect(sent('get /users').length).toBeGreaterThan(0);
  });

  it('works without the warehouses, and can load them again in the dialog', async () => {
    const { answers } = await open({ 'get /warehouses': NETWORK_ERROR });
    await screen.findByText('Warehouse Staff · Warehouse 1');
    await click('Change access of Ravi');
    answers['get /warehouses'] = ok({ warehouses: [delhi] });
    await clickInDialog('Try again');
    await waitFor(() => expect(dialog().getByLabelText('Warehouse').value).toBe('1'));
  });
});

describe('add staff', () => {
  const fill = async (role = 'Warehouse Staff') => {
    await click('Add staff');
    await type('Name', ' Sita ');
    await type('Email', 'sita@example.com');
    await choose('Role', role);
    await type('Temporary password', PASSWORD);
    await type('Confirm password', PASSWORD);
  };

  it('sends the account and never keeps the password', async () => {
    const { sent, store, actions } = await open({ 'post /users': ok({ user: { ...ravi, name: 'Sita' } }, 201) });
    await fill();
    await choose('Warehouse', 'DEL – Delhi Warehouse');
    await clickInDialog('Add staff');
    await screen.findByText(/Account for Sita added/);
    expect(sent('post /users')).toEqual([{
      name: 'Sita', email: 'sita@example.com', password: PASSWORD, role: 'WAREHOUSE_STAFF', warehouseId: 1,
    }]);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(JSON.stringify([store.getState(), actions]) + document.body.innerHTML + currentPath()).not.toContain(PASSWORD.trim());
  });

  it('asks for a warehouse only for warehouse staff, and offers only active ones', async () => {
    const { sent } = await open({ 'post /users': ok({ user: meena }, 201) });
    await fill();
    expect(within(dialog().getByLabelText('Warehouse')).getAllByRole('option').map((o) => o.textContent))
      .toEqual(['Choose a warehouse', 'DEL – Delhi Warehouse', 'PNQ – Pune Warehouse']);
    await choose('Warehouse', 'DEL – Delhi Warehouse');
    await choose('Role', 'Admin');
    expect(dialog().queryByLabelText('Warehouse')).toBeNull();
    await type('Phone', '+919876543210');
    await clickInDialog('Add staff');
    await screen.findByText(/added/);
    expect(sent('post /users')[0]).toEqual({
      name: 'Sita', email: 'sita@example.com', password: PASSWORD, role: 'ADMIN', phone: '+919876543210',
    });
  });

  it('says so if there is no active warehouse', async () => {
    await open({ 'get /warehouses': ok({ warehouses: [closed] }) });
    await fill();
    expect(noteOf(dialog().getByLabelText('Warehouse'))).toBe('There is no active warehouse. Add one first.');
  });

  it('does not send an incomplete form', async () => {
    const { sent } = await open();
    await click('Add staff');
    await type('Phone', '12');
    await type('Temporary password', 'short');
    await clickInDialog('Add staff');
    const notes = { Name: 'is required', Email: 'is required', Role: 'is required', Phone: 'must have 10 to 15 digits', 'Temporary password': 'must have at least 8 characters', 'Confirm password': 'does not match' };
    for (const [label, note] of Object.entries(notes)) expect(noteOf(dialog().getByLabelText(label))).toBe(`${label} ${note}`);
    await choose('Role', 'Warehouse Staff');
    await clickInDialog('Add staff');
    expect(noteOf(dialog().getByLabelText('Warehouse'))).toBe('Warehouse is required');
    expect(sent('post /users')).toEqual([]);
  });

  it.each([
    [fail(409, 'EMAIL_TAKEN'), 'Email', 'Email is already registered'],
    [fail(400, 'INVALID_WAREHOUSE'), 'Warehouse', 'Warehouse must be an active warehouse'],
    [fail(400, 'VALIDATION_ERROR', { details: [{ field: 'email', message: 'is not a valid email' }] }), 'Email', 'Email is not a valid email'],
  ])('shows a refusal at its input and keeps what was typed', async (answer, label, note) => {
    await open({ 'post /users': answer });
    await fill();
    await choose('Warehouse', 'DEL – Delhi Warehouse');
    await clickInDialog('Add staff');
    await dialog().findByRole('alert');
    expect(noteOf(dialog().getByLabelText(label))).toBe(note);
    expect(dialog().getByLabelText('Temporary password').value).toBe(PASSWORD);
  });

  it('after a timeout says that it may have worked', async () => {
    await open({ 'post /users': TIMEOUT });
    await fill('Admin');
    await clickInDialog('Add staff');
    expect((await dialog().findByRole('alert')).textContent).toMatch(/may still have worked/);
  });
});

describe('change access', () => {
  it('sends only what changed', async () => {
    const { sent } = await open({ 'patch /users/2': ok({ user: ravi }) });
    await click('Change access of Ravi');
    await waitFor(() => expect(dialog().getByLabelText('Warehouse').value).toBe('1'));
    await choose('Warehouse', 'PNQ – Pune Warehouse');
    await clickInDialog('Save access');
    await screen.findByText('Access of Ravi saved.');
    await click('Change access of Ravi');
    await choose('Role', 'Inventory Manager');
    await clickInDialog('Save access');
    await waitFor(() => expect(sent('patch /users/2')).toEqual([{ warehouseId: 2 }, { role: 'INVENTORY_MANAGER' }]));
  });

  it('a manager who becomes warehouse staff needs a warehouse', async () => {
    const { sent } = await open({ 'patch /users/3': ok({ user: meena }) });
    await click('Change access of Meena');
    await choose('Role', 'Warehouse Staff');
    await clickInDialog('Save access');
    expect(noteOf(dialog().getByLabelText('Warehouse'))).toBe('Warehouse is required');
    await choose('Warehouse', 'DEL – Delhi Warehouse');
    await clickInDialog('Save access');
    await screen.findByText('Access of Meena saved.');
    expect(sent('patch /users/3')).toEqual([{ role: 'WAREHOUSE_STAFF', warehouseId: 1 }]);
  });

  it('sends nothing if nothing changed', async () => {
    const { sent } = await open();
    await click('Change access of Meena');
    await clickInDialog('Save access');
    await screen.findByText('Access of Meena saved.');
    expect(sent('patch /users/3')).toEqual([]);
  });
});

describe('activate and deactivate', () => {
  it('asks first, then sends it', async () => {
    const { sent } = await open({ 'patch /users/4': ok({ user: kiran }) });
    await click('Deactivate Kiran');
    expect(dialog().getByText(/logged out at once/)).toBeTruthy();
    expect(sent('patch /users/4')).toEqual([]);
    await clickInDialog('Deactivate');
    await screen.findByText('Account of Kiran deactivated.');
    expect(sent('patch /users/4')).toEqual([{ isActive: false }]);
  });

  it('explains what to do if the warehouse was closed, and shows the refusal', async () => {
    const message = 'Warehouse staff need an active warehouse';
    await open({
      'get /users': userList([{ ...ravi, isActive: false, warehouseId: 3 }]), 'patch /users/2': fail(400, 'INVALID_WAREHOUSE', { message }),
    });
    await screen.findByText('Warehouse Staff · OLD – Old Warehouse (inactive)');
    await click('Activate Ravi');
    expect(dialog().getByText(/Use “Change access” to choose another one first/)).toBeTruthy();
    await clickInDialog('Activate');
    expect((await dialog().findByRole('alert')).textContent).toBe(message);
    await clickInDialog('Cancel');
    await click('Change access of Ravi');
    expect(dialog().getByLabelText('Warehouse').value).toBe(''); // the closed one is not offered
  });
});

describe('reset password', () => {
  it('sends only the password, and keeps it nowhere', async () => {
    const { sent, store, actions } = await open({ 'post /users/2/reset-password': ok(null) });
    await click('Reset password of Ravi');
    await type('Temporary password', PASSWORD);
    await type('Confirm password', 'something else');
    await clickInDialog('Reset password');
    expect(noteOf(dialog().getByLabelText('Confirm password'))).toBe('Confirm password does not match');
    await userEvent.clear(dialog().getByLabelText('Confirm password'));
    await type('Confirm password', PASSWORD);
    await clickInDialog('Reset password');
    await screen.findByText(/Password of Ravi reset/);
    expect(sent('post /users/2/reset-password')).toEqual([{ password: PASSWORD }]);
    expect(JSON.stringify([store.getState(), actions]) + document.body.innerHTML).not.toContain(PASSWORD.trim());
  });
});

describe('who may open it', () => {
  it.each(['INVENTORY_MANAGER', 'WAREHOUSE_STAFF', 'CUSTOMER'])('%s cannot, and no data is requested', async (role) => {
    const { sent } = openAs(role, '/admin/users');
    await findHeading('Access denied');
    expect([...sent('get /users'), ...sent('get /warehouses')]).toEqual([]);
  });
});
