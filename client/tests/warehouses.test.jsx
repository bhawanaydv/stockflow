import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { dialog, findHeading, noteOf } from './support/catalogue.js';
import { delhi, openAs, pune } from './support/people.js';
import { fail, NETWORK_ERROR, ok } from './support/renderApp.jsx';

const open = async (answers, role = 'ADMIN') => {
  const app = openAs(role, '/admin/warehouses', answers);
  await findHeading('Warehouses');
  return app;
};
const click = async (name) => userEvent.click(await screen.findByRole('button', { name }));
const clickInDialog = (name) => userEvent.click(dialog().getByRole('button', { name }));
const fill = async (values) => {
  for (const [label, value] of Object.entries(values)) {
    await userEvent.clear(dialog().getByLabelText(label));
    if (value) await userEvent.type(dialog().getByLabelText(label), value);
  }
};
const input = { Code: ' blr ', Name: 'Bengaluru  Warehouse', Address: 'Shed 8', City: 'Bengaluru', State: 'Karnataka', Pincode: '560058' };
const inUse = (message) => fail(409, 'WAREHOUSE_IN_USE', { message });

describe('warehouses page', () => {
  it('lists warehouses with address and status', async () => {
    await open();
    expect((await screen.findByRole('heading', { name: /OLD – Old Warehouse/ })).textContent).toContain('Inactive');
    expect(screen.getByText('Plot 12, Pune, Maharashtra 411001')).toBeTruthy();
  });

  it('offers a retry when loading fails, and says when there are none', async () => {
    const { answers } = await open({ 'get /warehouses': NETWORK_ERROR });
    await screen.findByText(/Could not reach the server/);
    answers['get /warehouses'] = ok({ warehouses: [] });
    await click('Try again');
    await screen.findByText('No warehouses yet.');
  });

  it('adds a warehouse and loads the list again', async () => {
    const { sent } = await open({ 'post /warehouses': ok({ warehouse: pune }, 201) });
    await screen.findByRole('heading', { name: /DEL/ });
    const before = sent('get /warehouses').length;
    await click('Add warehouse');
    await fill(input);
    await clickInDialog('Add warehouse');
    await screen.findByText('Warehouse added.');
    expect(sent('post /warehouses')).toEqual([{
      code: 'BLR', name: 'Bengaluru Warehouse', addressLine: 'Shed 8', city: 'Bengaluru', state: 'Karnataka', pincode: '560058',
    }]);
    expect(sent('get /warehouses').length).toBe(before + 1);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it.each([
    ['Code', 'D', 'Code must have 2 to 10 letters (A-Z) or digits'], ['Code', 'DEL-1', 'Code must have 2 to 10 letters (A-Z) or digits'],
    ['Name', '', 'Name is required'], ['City', '', 'City is required'],
    ['Pincode', '', 'Pincode is required'], ['Pincode', '01100', 'Pincode must have 6 digits'],
  ])('does not send %s %j', async (label, value, note) => {
    const { sent } = await open();
    await click('Add warehouse');
    await fill({ ...input, [label]: value });
    await clickInDialog('Add warehouse');
    expect(noteOf(dialog().getByLabelText(label))).toBe(note);
    expect(sent('post /warehouses')).toEqual([]);
  });

  it('shows a code that is taken next to the input', async () => {
    await open({ 'post /warehouses': fail(409, 'WAREHOUSE_TAKEN') });
    await click('Add warehouse');
    await fill(input);
    await clickInDialog('Add warehouse');
    await dialog().findByRole('alert');
    expect(noteOf(dialog().getByLabelText('Code'))).toBe('Code is already used by another warehouse');
  });

  it('edits without the code, and sends only what changed', async () => {
    const { sent } = await open({ 'patch /warehouses/1': ok({ warehouse: delhi }) });
    await click('Edit DEL');
    expect(dialog().queryByLabelText('Code')).toBeNull();
    await fill({ City: 'Delhi' });
    await clickInDialog('Save warehouse');
    await screen.findByText('Warehouse saved.');
    expect(sent('patch /warehouses/1')).toEqual([{ city: 'Delhi' }]);
  });

  it('sends nothing if nothing changed', async () => {
    const { sent } = await open();
    await click('Edit DEL');
    await clickInDialog('Save warehouse');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(sent('patch /warehouses/1')).toEqual([]);
  });

  it('a warehouse in use stays active, and the dialog says why', async () => {
    const message = 'This warehouse still has stock, active staff. Finish or move them first.';
    await open({ 'patch /warehouses/1': inUse(message) });
    await click('Deactivate DEL');
    await clickInDialog('Deactivate');
    expect((await dialog().findByRole('alert')).textContent).toBe(message);
    expect(dialog().getByRole('button', { name: 'Deactivate' })).toBeTruthy(); // can be tried again
    expect(dialog().queryByRole('button', { name: 'Deactivate instead' })).toBeNull();
  });

  it('a used warehouse cannot be deleted; deactivating is offered and can fail too', async () => {
    const { answers, sent } = await open({ 'delete /warehouses/1': inUse('Has stock history.'), 'patch /warehouses/1': inUse('Still has stock.') });
    await click('Delete DEL');
    await clickInDialog('Delete');
    await dialog().findByText('Has stock history.');
    await clickInDialog('Deactivate instead');
    await dialog().findByText('Still has stock.');
    answers['patch /warehouses/1'] = ok({ warehouse: delhi });
    await clickInDialog('Deactivate instead');
    await screen.findByText('Warehouse deactivated.');
    expect(sent('patch /warehouses/1')).toEqual([{ isActive: false }, { isActive: false }]);
  });

  it('activates and deletes after asking', async () => {
    const { sent } = await open({ 'patch /warehouses/3': ok({}), 'delete /warehouses/2': ok(null) });
    await click('Activate OLD');
    await clickInDialog('Activate');
    await screen.findByText('Warehouse activated.');
    await click('Delete PNQ');
    expect(sent('delete /warehouses/2')).toEqual([]);
    await clickInDialog('Delete');
    await screen.findByText('Warehouse deleted.');
  });
});

describe('who may open it', () => {
  it('an inventory manager can only look', async () => {
    await open({}, 'INVENTORY_MANAGER');
    await screen.findByRole('heading', { name: /DEL/ });
    expect(within(screen.getByRole('main')).queryAllByRole('button')).toEqual([]);
  });

  it.each(['WAREHOUSE_STAFF', 'CUSTOMER'])('%s cannot, and no data is requested', async (role) => {
    const { sent } = openAs(role, '/admin/warehouses');
    await findHeading('Access denied');
    expect(sent('get /warehouses')).toEqual([]);
  });
});
