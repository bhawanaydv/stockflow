import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { fail, makeUser, ok, renderApp, SESSION_ENDED } from './support/renderApp.jsx';

async function openAccount(answers, user = makeUser({ phone: '9876543210' })) {
  const app = renderApp({ path: '/account', user, answers });
  await screen.findByRole('heading', { name: 'My account' });
  return app;
}
const section = (name) => within(screen.getByRole('region', { name }));
const noteOf = (input) => document.getElementById(input.getAttribute('aria-describedby')).textContent;

describe('profile', () => {
  it('saves the name everywhere, and an empty phone as null', async () => {
    const { sent } = await openAccount({ 'patch /users/me': ok({ user: makeUser({ name: 'New name' }) }) });
    const form = section('Profile');
    await userEvent.clear(form.getByLabelText('Name'));
    await userEvent.type(form.getByLabelText('Name'), 'New name');
    await userEvent.clear(form.getByLabelText('Phone'));
    await userEvent.click(form.getByRole('button', { name: 'Save' }));
    await form.findByText('Profile saved.');
    expect(sent('patch /users/me')).toEqual([{ name: 'New name', phone: null }]);
    expect(screen.getByRole('link', { name: 'New name' })).toBeTruthy();
  });
});

describe('password', () => {
  async function change(answer, { current = 'old-password', next = 'new-password', confirm = next } = {}) {
    const app = await openAccount({ 'patch /users/me/password': answer });
    const form = section('Password');
    await userEvent.type(form.getByLabelText('Current password'), current);
    await userEvent.type(form.getByLabelText('New password'), next);
    await userEvent.type(form.getByLabelText('Confirm password'), confirm);
    await userEvent.click(form.getByRole('button', { name: 'Change password' }));
    return { ...app, form };
  }

  it('changes it, clears the fields and stays logged in', async () => {
    const { form, sent, store, actions } = await change(ok(null));
    await form.findByText(/Password changed/);
    expect(sent('patch /users/me/password')).toEqual([{ currentPassword: 'old-password', newPassword: 'new-password' }]);
    expect(form.getByLabelText('New password').value).toBe('');
    expect(store.getState().auth.status).toBe('loggedIn');
    expect(actions.map((action) => action.type)).toContain('auth/passwordChanged');
    expect(JSON.stringify([actions, store.getState()])).not.toMatch(/old-password|new-password/);
  });

  it.each([
    ['WRONG_PASSWORD', 'Current password', 'Current password is not correct'],
    ['SAME_PASSWORD', 'New password', 'New password must be different from the current one'],
  ])('shows %s next to its field', async (code, label, note) => {
    const { form } = await change(fail(400, code));
    await form.findByRole('alert');
    expect(noteOf(form.getByLabelText(label))).toBe(note);
  });

  it('does not send passwords that do not match', async () => {
    const { form, sent } = await change(ok(null), { confirm: 'other-password' });
    expect(noteOf(form.getByLabelText('Confirm password'))).toBe('Confirm password does not match');
    expect(sent('patch /users/me/password')).toEqual([]);
  });

  it('shows how long to wait after too many attempts', async () => {
    const { form } = await change(fail(429, 'TOO_MANY_ATTEMPTS', { headers: { 'retry-after': '5' } }));
    expect((await form.findByRole('button', { name: /Try again in 0:0/ })).disabled).toBe(true);
  });
});

describe('log out from all devices', () => {
  const press = () => userEvent.click(screen.getByRole('button', { name: 'Log out from all devices' }));

  it('ends this session too', async () => {
    const { sent } = await openAccount({ 'post /auth/logout-all': ok(null) });
    await press();
    await screen.findByRole('heading', { name: 'Login' });
    expect(sent('post /auth/logout-all')).toHaveLength(1);
  });

  it('shows a failure and stays logged in', async () => {
    const { store } = await openAccount({ 'post /auth/logout-all': fail(503, 'X', { message: 'Please try again' }) });
    await press();
    expect((await screen.findByRole('alert')).textContent).toBe('Please try again');
    expect(store.getState().auth.status).toBe('loggedIn');
  });

  it('treats an already ended session as logged out', async () => {
    await openAccount({ 'post /auth/logout-all': SESSION_ENDED });
    await press();
    await screen.findByRole('heading', { name: 'Login' });
  });
});
