import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it } from 'vitest';
import { currentPath, fail, makeUser, ok, renderApp } from './support/renderApp.jsx';

const valid = { Name: 'Asha', Email: 'asha@example.com', Password: 'password-1', 'Confirm password': 'password-1' };

async function register(answer, values = {}) {
  const app = renderApp({ path: '/register', answers: { 'post /auth/register': answer } });
  await screen.findByRole('heading', { name: 'Create an account' });
  for (const [label, value] of Object.entries({ ...valid, ...values })) {
    if (value) await userEvent.type(screen.getByLabelText(label), value);
  }
  await userEvent.click(screen.getByRole('button', { name: 'Create account' }));
  return app;
}
const noteOf = (label) =>
  document.getElementById(screen.getByLabelText(label).getAttribute('aria-describedby'))?.textContent;

it('sends only the fields the API knows, and logs the customer in', async () => {
  const { sent } = await register(ok({ user: makeUser() }, 201));
  await waitFor(() => expect(currentPath()).toBe('/'));
  expect(sent('post /auth/register')).toEqual([{ name: 'Asha', email: 'asha@example.com', password: 'password-1' }]);
  expect(screen.getByRole('link', { name: 'Asha' })).toBeTruthy();
});

it('sends the phone number if there is one', async () => {
  const { sent } = await register(ok({ user: makeUser() }, 201), { Phone: '9876543210' });
  await waitFor(() => expect(sent('post /auth/register')[0]?.phone).toBe('9876543210'));
});

it.each([
  ['a missing name', { Name: '' }, 'Name', 'Name is required'],
  ['a short password', { Password: 'short', 'Confirm password': 'short' }, 'Password', 'Password must have at least 8 characters'],
  ['more than 72 bytes', { Password: 'अ'.repeat(25), 'Confirm password': 'अ'.repeat(25) }, 'Password', 'Password is too long'],
  ['different passwords', { 'Confirm password': 'password-2' }, 'Confirm password', 'Confirm password does not match'],
])('stops %s before sending', async (_name, values, label, note) => {
  const { sent } = await register(ok({}), values);
  expect(noteOf(label)).toBe(note);
  expect(sent('post /auth/register')).toEqual([]);
});

it('shows a used email next to the email field', async () => {
  await register(fail(409, 'EMAIL_TAKEN', { message: 'An account with this email already exists' }));
  await screen.findByRole('alert');
  expect(noteOf('Email')).toBe('Email is already registered');
  expect(document.activeElement).toBe(screen.getByLabelText('Email'));
});

it('shows messages of the API next to their fields', async () => {
  const details = [{ field: 'phone', message: 'must have 10 to 15 digits' }];
  await register(fail(400, 'VALIDATION_ERROR', { details }), { Phone: '12' });
  await screen.findByRole('alert');
  expect(noteOf('Phone')).toBe('Phone must have 10 to 15 digits');
});
