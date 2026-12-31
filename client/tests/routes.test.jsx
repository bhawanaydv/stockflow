import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { AppRoutes } from '../src/routes/AppRoutes.jsx';
import { adminSections } from '../src/routes/adminSections.jsx';
import { checkSession } from '../src/features/auth/authSlice.js';
import { currentPath, fail, makeUser, ok, renderApp } from './support/renderApp.jsx';

const HEADINGS = {
  home: 'StockFlow store', login: 'Login', register: 'Create an account', account: 'My account',
  password: 'Change your password', dashboard: 'Dashboard', denied: 'Access denied', missing: 'Page not found',
};
const heading = (page) => screen.findByRole('heading', { level: 1, name: HEADINGS[page] });

// path → [page shown, address] for each kind of visitor
const staffAccess = {
  '/': ['home', '/'], '/login': ['dashboard', '/admin'], '/register': ['dashboard', '/admin'],
  '/account': ['account', '/account'], '/change-password': ['password', '/change-password'],
  '/admin': ['dashboard', '/admin'], '/nope': ['missing', '/nope'], '/admin/nope': ['missing', '/admin/nope'],
};
const access = {
  guest: {
    '/': ['home', '/'], '/login': ['login', '/login'], '/register': ['register', '/register'],
    '/account': ['login', '/login'], '/change-password': ['login', '/login'], '/admin': ['login', '/login'],
    '/nope': ['missing', '/nope'],
  },
  CUSTOMER: { ...staffAccess, '/login': ['home', '/'], '/register': ['home', '/'], '/admin': ['denied', '/admin'] },
  WAREHOUSE_STAFF: staffAccess,
  INVENTORY_MANAGER: staffAccess,
  ADMIN: staffAccess,
};
const cases = Object.entries(access).flatMap(([visitor, pages]) =>
  Object.entries(pages).map(([path, [page, address]]) => [visitor, path, page, address]));

describe('route access', () => {
  it.each(cases)('%s opens %s → %s', async (visitor, path, page, address) => {
    renderApp({ path, user: visitor === 'guest' ? null : makeUser({ role: visitor }) });
    await heading(page);
    expect(currentPath()).toBe(address);
  });

  const temporary = ['CUSTOMER', 'WAREHOUSE_STAFF', 'INVENTORY_MANAGER', 'ADMIN'].flatMap((role) =>
    ['/', '/login', '/account', '/admin', '/nope'].map((path) => [role, path]));
  it.each(temporary)('%s with a temporary password cannot open %s', async (role, path) => {
    renderApp({ path, user: makeUser({ role, mustChangePassword: true }) });
    await heading('password');
    expect(currentPath()).toBe('/change-password');
    expect(screen.getAllByRole('heading')).toHaveLength(1);
  });

  it('does not show customers the admin menu around "Access denied"', async () => {
    renderApp({ path: '/admin', user: makeUser() });
    await heading('denied');
    expect(screen.queryByRole('navigation', { name: 'Admin' })).toBeNull();
    expect(screen.queryByText('StockFlow Admin')).toBeNull();
    expect(screen.getAllByRole('link').map((link) => link.getAttribute('href'))).not.toContain('/admin');
  });

  it('"Access denied" offers customers a way out', async () => {
    renderApp({ path: '/admin', user: makeUser(), answers: { 'post /auth/logout': ok(null) } });
    await heading('denied');
    expect(screen.getByRole('navigation', { name: 'Main' })).toBeTruthy();
    await userEvent.click(screen.getByRole('link', { name: 'Go to home' }));
    await heading('home');
    await userEvent.click(screen.getByRole('button', { name: 'Log out' }));
    await screen.findByRole('link', { name: 'Login' });
  });

  it.each(['/admin', '/account', '/login'])('a failed login check on %s keeps the brand and offers a retry', async (path) => {
    const { answers } = renderApp({ path, answers: { 'get /auth/me': fail(503, 'SERVICE_UNAVAILABLE') } });
    await screen.findByRole('heading', { level: 1, name: 'Could not check your login' });
    expect(screen.getByRole('link', { name: 'StockFlow' })).toBeTruthy();
    expect(screen.queryByText('StockFlow Admin')).toBeNull();
    expect(screen.queryByRole('navigation', { name: 'Admin' })).toBeNull();
    expect(currentPath()).toBe(path);
    answers['get /auth/me'] = ok({ user: makeUser({ role: 'ADMIN' }) });
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await heading(path === '/account' ? 'account' : 'dashboard');
  });

  it('shows no protected page and no login page while the check is running', async () => {
    let answer;
    renderApp({ path: '/admin', answers: { 'get /auth/me': new Promise((resolve) => { answer = resolve; }) } });
    expect(screen.getByRole('status').textContent).toBe('Loading…');
    expect(screen.queryByRole('heading')).toBeNull();
    expect(currentPath()).toBe('/admin');
    answer({ status: 200, body: { success: true, data: { user: makeUser({ role: 'ADMIN' }) } } });
    await heading('dashboard');
  });
});

describe('permissions inside the admin area', () => {
  // Example pages. The real ones are tested in catalogueAccess.test.jsx.
  const sections = [
    adminSections[0], // Dashboard
    { path: 'staff', label: 'Staff', roles: ['ADMIN'], element: <h1>Staff page</h1> },
    { path: 'products', label: 'Products', roles: ['ADMIN', 'INVENTORY_MANAGER'], element: <h1>Products page</h1> },
    { path: 'forgotten', label: 'Forgotten', element: <h1>Forgotten page</h1> },
  ];

  async function open(role, path) {
    const app = renderApp({ path, user: makeUser({ role }), routes: <AppRoutes sections={sections} /> });
    app.store.dispatch(checkSession());
    return screen.findByRole('navigation', { name: 'Admin' });
  }

  it.each([
    ['ADMIN', ['Dashboard', 'Staff', 'Products']],
    ['INVENTORY_MANAGER', ['Dashboard', 'Products']],
    ['WAREHOUSE_STAFF', ['Dashboard']],
  ])('%s sees only %j in the menu', async (role, labels) => {
    const menu = await open(role, '/admin');
    expect(within(menu).getAllByRole('link').map((link) => link.textContent)).toEqual(labels);
  });

  it.each([
    ['ADMIN', 'staff', 'Staff page'],
    ['INVENTORY_MANAGER', 'staff', 'Access denied'],
    ['WAREHOUSE_STAFF', 'staff', 'Access denied'],
    ['INVENTORY_MANAGER', 'products', 'Products page'],
    ['WAREHOUSE_STAFF', 'products', 'Access denied'],
    ['ADMIN', 'forgotten', 'Access denied'], // no roles listed: closed for everyone
  ])('%s opens /admin/%s directly → %s', async (role, path, title) => {
    await open(role, `/admin/${path}`);
    expect(screen.getAllByRole('heading', { level: 1 }).map((h) => h.textContent)).toEqual([title]);
  });

  it('staff without permission for one page can go back to their dashboard', async () => {
    await open('WAREHOUSE_STAFF', '/admin/staff');
    await userEvent.click(screen.getByRole('link', { name: 'Go to dashboard' }));
    await heading('dashboard');
  });

  it('every real section names its roles, and never customers', () => {
    for (const { roles } of adminSections) {
      expect(roles.length).toBeGreaterThan(0);
      expect(roles).not.toContain('CUSTOMER');
    }
  });
});
