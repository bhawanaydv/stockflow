import { STAFF_ROLES } from '../features/auth/roles.js';
import { DashboardPage } from '../pages/admin/DashboardPage.jsx';

// Pages of the admin area. Being staff opens the area, but every page names the roles that
// may use it. The same list builds the menu and guards the routes, so they cannot differ.
// path '' is /admin itself. Later phases add their pages here.
export const adminSections = [
  { path: '', label: 'Dashboard', roles: STAFF_ROLES, element: <DashboardPage /> },
];
