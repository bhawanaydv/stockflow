import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { request } from '../src/services/api.js';
import { currentPath, fail, makeUser, NETWORK_ERROR, ok, renderApp, SESSION_ENDED, TIMEOUT } from './support/renderApp.jsx';

const heading = (name) => screen.findByRole('heading', { level: 1, name });
const click = (name) => userEvent.click(screen.getByRole('button', { name }));

describe('checking the session at the start', () => {
  it('asks only once, also in StrictMode', async () => {
    const { sent } = renderApp();
    await screen.findByRole('link', { name: 'Login' });
    expect(sent('get /auth/me')).toHaveLength(1);
  });

  it.each([
    ['503', fail(503, 'SERVICE_UNAVAILABLE')],
    ['500', fail(500, 'INTERNAL_ERROR')],
    ['network error', NETWORK_ERROR],
    ['timeout', TIMEOUT],
    ['an HTML page with status 200', { status: 200, body: '<html>' }],
  ])('%s does not count as logged out, and can be retried', async (_name, answer) => {
    const app = renderApp({ path: '/account', answers: { 'get /auth/me': answer } });
    await screen.findByText(/Could not check your login/);
    expect(currentPath()).toBe('/account');
    app.answers['get /auth/me'] = ok({ user: makeUser() });
    await click('Try again');
    await heading('My account');
  });
});

describe('a session that ends while the app is open', () => {
  it('leads to the login page with an explanation, and back after login', async () => {
    const app = renderApp({
      path: '/account?tab=1', user: makeUser(),
      answers: { 'patch /users/me': SESSION_ENDED, 'post /auth/login': ok({ user: makeUser() }) },
    });
    await heading('My account');
    await click('Save');
    await heading('Login');
    expect(screen.getByText('Your session has ended. Please log in again.')).toBeTruthy();
    expect(app.store.getState().auth.user).toBeNull();

    await userEvent.type(screen.getByLabelText('Email'), 'asha@example.com');
    await userEvent.type(screen.getByLabelText('Password'), 'password-1');
    await click('Log in');
    await heading('My account');
    expect(currentPath()).toBe('/account?tab=1');
  });

  it('is not assumed for other errors, INVALID_CREDENTIALS included', async () => {
    const { store, answers } = renderApp({ user: makeUser() });
    await screen.findByRole('link', { name: 'Asha' });
    for (const answer of [fail(401, 'INVALID_CREDENTIALS'), fail(401, 'SOMETHING_ELSE'), fail(403, 'FORBIDDEN'), fail(503, 'X'), NETWORK_ERROR]) {
      answers['post /auth/login'] = answer;
      await expect(request('post', '/auth/login', {})).rejects.toThrow();
      expect(store.getState().auth.status).toBe('loggedIn');
    }
  });

  it('is ignored when the answer belongs to an older login', async () => {
    let answerOld;
    const { store, answers } = renderApp({
      path: '/account', user: makeUser(),
      answers: { 'get /slow': new Promise((resolve) => { answerOld = resolve; }) },
    });
    await heading('My account');
    const old = request('get', '/slow').catch((err) => err.code);
    answers['patch /users/me'] = ok({ user: makeUser({ name: 'Asha' }) });
    await click('Save');
    await screen.findByText('Profile saved.');
    answerOld(SESSION_ENDED);
    expect(await old).toBe('UNAUTHENTICATED');
    expect(store.getState().auth.status).toBe('loggedIn');
  });

  it('asks for a new password when an admin has just reset it', async () => {
    renderApp({ path: '/account', user: makeUser(), answers: { 'patch /users/me': fail(403, 'PASSWORD_CHANGE_REQUIRED') } });
    await heading('My account');
    await click('Save');
    await heading('Change your password');
  });
});

describe('logout', () => {
  it('forgets the user, and does not send the next person to the same page', async () => {
    const { store, answers } = renderApp({
      path: '/admin', user: makeUser({ role: 'ADMIN' }), answers: { 'post /auth/logout': ok(null) },
    });
    await heading('Dashboard');
    await click('Log out');
    await heading('Login');
    expect(store.getState().auth.user).toBeNull();
    expect(screen.queryByText(/session has ended/)).toBeNull();

    answers['post /auth/login'] = ok({ user: makeUser() });
    await userEvent.type(screen.getByLabelText('Email'), 'a@example.com');
    await userEvent.type(screen.getByLabelText('Password'), 'x');
    await click('Log in');
    await heading('StockFlow store');
  });

  it.each([['server error', fail(503, 'X')], ['network error', NETWORK_ERROR]])(
    'does not pretend to work after a %s', async (_name, answer) => {
      const { store } = renderApp({ user: makeUser(), answers: { 'post /auth/logout': answer } });
      await screen.findByRole('link', { name: 'Asha' });
      await click('Log out');
      expect((await screen.findByRole('alert')).textContent).toContain('You are still logged in');
      expect(store.getState().auth.status).toBe('loggedIn');
    },
  );

  it('works while a password change is required', async () => {
    renderApp({ user: makeUser({ mustChangePassword: true }), answers: { 'post /auth/logout': ok(null) } });
    await heading('Change your password');
    await click('Log out');
    await heading('Login');
  });
});

it('keeps working if a late error arrives after leaving the page', async () => {
  const app = renderApp({ user: makeUser() });
  await screen.findByRole('link', { name: 'Asha' });
  app.answers['get /late'] = SESSION_ENDED;
  await act(() => request('get', '/late').catch(() => {}));
  await waitFor(() => expect(screen.getByRole('link', { name: 'Login' })).toBeTruthy());
  expect(currentPath()).toBe('/'); // a public page stays open
});
