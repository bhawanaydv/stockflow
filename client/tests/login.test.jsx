import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { currentPath, fail, makeUser, NETWORK_ERROR, ok, renderApp, TIMEOUT } from './support/renderApp.jsx';

const PASSWORD = '  my secret password ';
const heading = (name) => screen.findByRole('heading', { level: 1, name });

async function openLogin(answer, path = '/login') {
  const app = renderApp({ path, answers: { 'post /auth/login': answer } });
  await heading('Login');
  return app;
}
async function logIn(password = PASSWORD) {
  await userEvent.type(screen.getByLabelText('Email'), 'asha@example.com');
  await userEvent.type(screen.getByLabelText('Password'), password);
  await userEvent.click(screen.getByRole('button', { name: 'Log in' }));
}

describe('login', () => {
  it.each([
    ['CUSTOMER', '/'], ['WAREHOUSE_STAFF', '/admin'], ['INVENTORY_MANAGER', '/admin'], ['ADMIN', '/admin'],
  ])('sends the password unchanged and takes %s to %s', async (role, path) => {
    const { sent } = await openLogin(ok({ user: makeUser({ role }) }));
    await logIn();
    await waitFor(() => expect(currentPath()).toBe(path));
    expect(sent('post /auth/login')).toEqual([{ email: 'asha@example.com', password: PASSWORD }]);
  });

  it('goes back to the page the user wanted', async () => {
    await openLogin(ok({ user: makeUser() }), '/account?tab=1');
    await logIn();
    await heading('My account');
    expect(currentPath()).toBe('/account?tab=1');
  });

  it('asks for a new password first, then continues to the wanted page', async () => {
    const { answers } = await openLogin(ok({ user: makeUser({ role: 'ADMIN', mustChangePassword: true }) }), '/account');
    await logIn();
    await heading('Change your password');
    answers['patch /users/me/password'] = ok(null);
    await userEvent.type(screen.getByLabelText('Current password'), PASSWORD);
    await userEvent.type(screen.getByLabelText('New password'), 'brand-new-1');
    await userEvent.type(screen.getByLabelText('Confirm password'), 'brand-new-1');
    await userEvent.click(screen.getByRole('button', { name: 'Change password' }));
    await heading('My account');
  });

  it('shows a wrong password in the form, not as an ended session', async () => {
    const { store } = await openLogin(fail(401, 'INVALID_CREDENTIALS', { message: 'Invalid email or password' }));
    await logIn();
    expect((await screen.findByRole('alert')).textContent).toBe('Invalid email or password');
    expect(screen.queryByText(/session has ended/)).toBeNull();
    expect(store.getState().auth).toEqual({ status: 'guest', user: null, endedBy: null });
    expect(screen.getByLabelText('Email').value).toBe('asha@example.com');
  });

  it.each([
    ['503', fail(503, 'SERVICE_UNAVAILABLE', { message: 'Please try again in a moment' }), 'Please try again in a moment'],
    ['network error', NETWORK_ERROR, 'Could not reach the server'],
    ['timeout', TIMEOUT, 'may still have worked'],
    ['proxy error page', { status: 502, body: '<html>' }, 'Something went wrong'],
  ])('keeps the form filled in after a %s', async (_name, answer, text) => {
    await openLogin(answer);
    await logIn();
    expect((await screen.findByRole('alert')).textContent).toContain(text);
    expect(screen.getByLabelText('Password').value).toBe(PASSWORD);
    expect(screen.getByRole('button', { name: 'Log in' }).disabled).toBe(false);
  });

  it('sends nothing if a field is empty, and explains it to screen readers', async () => {
    const { sent } = await openLogin(ok({}));
    await userEvent.click(screen.getByRole('button', { name: 'Log in' }));
    const email = screen.getByLabelText('Email');
    expect(document.getElementById(email.getAttribute('aria-describedby')).textContent).toBe('Email is required');
    expect(email.getAttribute('aria-invalid')).toBe('true');
    expect(document.activeElement).toBe(email);
    expect(sent('post /auth/login')).toEqual([]);
  });

  it('sends one request when the form is submitted twice', async () => {
    const { sent } = await openLogin(new Promise(() => {}));
    await userEvent.type(screen.getByLabelText('Email'), 'a@example.com');
    await userEvent.type(screen.getByLabelText('Password'), 'x');
    const form = screen.getByLabelText('Email').closest('form');
    act(() => {
      form.requestSubmit();
      form.requestSubmit();
    });
    await waitFor(() => expect(screen.getByRole('button', { name: 'Please wait…' }).disabled).toBe(true));
    expect(sent('post /auth/login')).toHaveLength(1);
  });

  it('counts down after too many attempts, and blocks the Enter key too', async () => {
    const tooMany = fail(429, 'TOO_MANY_ATTEMPTS', { message: 'Too many attempts', headers: { 'retry-after': '65' } });
    const { sent } = await openLogin(tooMany);
    vi.useFakeTimers({ shouldAdvanceTime: true });
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'a@example.com' } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'x' } });
    const form = screen.getByLabelText('Email').closest('form');
    fireEvent.submit(form);
    await screen.findByText('Too many attempts');
    expect(screen.getByRole('button', { name: /Try again in 1:0/ }).disabled).toBe(true);
    fireEvent.submit(form);
    expect(sent('post /auth/login')).toHaveLength(1);

    act(() => vi.advanceTimersByTime(60_000));
    expect(screen.getByRole('button', { name: /Try again in 0:0/ }).disabled).toBe(true);
    act(() => vi.advanceTimersByTime(6_000));
    expect(screen.getByRole('button', { name: 'Log in' }).disabled).toBe(false);
  });

  it('never puts the password in Redux, the address or browser storage', async () => {
    const { store, actions } = await openLogin(ok({ user: makeUser() }));
    await logIn('my-secret-password');
    await waitFor(() => expect(currentPath()).toBe('/'));
    const everything = JSON.stringify([
      store.getState(), actions, currentPath(), { ...localStorage }, { ...sessionStorage }, document.cookie,
    ]);
    expect(actions.map((action) => action.type)).toContain('auth/userReceived');
    expect(everything).not.toContain('my-secret-password');
    expect(localStorage.length + sessionStorage.length).toBe(0);
  });
});
