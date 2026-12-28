import { Route, Routes } from 'react-router';
import { AdminLayout } from '../layouts/AdminLayout.jsx';
import { AuthLayout } from '../layouts/AuthLayout.jsx';
import { CustomerLayout } from '../layouts/CustomerLayout.jsx';
import { DashboardPage } from '../pages/admin/DashboardPage.jsx';
import { LoginPage } from '../pages/auth/LoginPage.jsx';
import { HomePage } from '../pages/customer/HomePage.jsx';
import { NotFoundPage } from '../pages/NotFoundPage.jsx';

export function AppRoutes() {
  return (
    <Routes>
      <Route element={<CustomerLayout />}>
        <Route index element={<HomePage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>

      <Route element={<AuthLayout />}>
        <Route path="login" element={<LoginPage />} />
      </Route>

      {/* TODO(Phase 3): protect admin routes by role. */}
      <Route path="admin" element={<AdminLayout />}>
        <Route index element={<DashboardPage />} />
      </Route>
    </Routes>
  );
}
