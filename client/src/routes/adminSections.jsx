import { ADMIN_ONLY, CATALOGUE_MANAGERS, STAFF_ROLES, WAREHOUSE_VIEWERS } from '../features/auth/roles.js';
import { CategoriesPage } from '../pages/admin/CategoriesPage.jsx';
import { DashboardPage } from '../pages/admin/DashboardPage.jsx';
import { NewProductPage } from '../pages/admin/NewProductPage.jsx';
import { ProductPage } from '../pages/admin/ProductPage.jsx';
import { ProductsPage } from '../pages/admin/ProductsPage.jsx';
import { UsersPage } from '../pages/admin/UsersPage.jsx';
import { WarehousesPage } from '../pages/admin/WarehousesPage.jsx';

// Pages of the admin area. Being staff opens the area, but every page names the roles that
// may use it. The same list builds the menu and guards the routes, so they cannot differ.
// path '' is /admin itself. Pages without a label are not in the menu. Later phases add
// their pages here.
export const adminSections = [
  { path: '', label: 'Dashboard', roles: STAFF_ROLES, element: <DashboardPage /> },
  { path: 'products', label: 'Products', roles: STAFF_ROLES, element: <ProductsPage /> },
  { path: 'products/new', roles: CATALOGUE_MANAGERS, element: <NewProductPage /> },
  { path: 'products/:id', roles: STAFF_ROLES, element: <ProductPage /> }, // read-only for warehouse staff
  { path: 'categories', label: 'Categories', roles: CATALOGUE_MANAGERS, element: <CategoriesPage /> },
  { path: 'warehouses', label: 'Warehouses', roles: WAREHOUSE_VIEWERS, element: <WarehousesPage /> }, // read-only for managers
  { path: 'users', label: 'Users', roles: ADMIN_ONLY, element: <UsersPage /> },
];
