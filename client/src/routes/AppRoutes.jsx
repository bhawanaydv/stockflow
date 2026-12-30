import { useSelector } from 'react-redux';
import { Navigate, Route, Routes, useLocation } from 'react-router';
import { STAFF_ROLES } from '../features/auth/roles.js';
import { AdminLayout } from '../layouts/AdminLayout.jsx';
import { AuthLayout } from '../layouts/AuthLayout.jsx';
import { CustomerLayout } from '../layouts/CustomerLayout.jsx';
import { AccountPage } from '../pages/account/AccountPage.jsx';
import { ChangePasswordPage } from '../pages/auth/ChangePasswordPage.jsx';
import { LoginPage } from '../pages/auth/LoginPage.jsx';
import { RegisterPage } from '../pages/auth/RegisterPage.jsx';
import { HomePage } from '../pages/customer/HomePage.jsx';
import { NotFoundPage } from '../pages/NotFoundPage.jsx';
import { AdminDenied, AdminSessionStatus } from './AdminFallbacks.jsx';
import { adminSections } from './adminSections.jsx';
import { GuestOnly } from './GuestOnly.jsx';
import { fullPath } from './paths.js';
import { RequireAuth } from './RequireAuth.jsx';
import { RequireRole } from './RequireRole.jsx';

export function AppRoutes({ sections = adminSections }) {
  const mustChangePassword = useSelector((state) => state.auth.user?.mustChangePassword);
  const location = useLocation();

  // Checked before all routes: the API refuses everything else until the password is changed.
  if (mustChangePassword && location.pathname !== '/change-password') {
    return <Navigate to="/change-password" replace state={{ from: location.state?.from ?? fullPath(location) }} />;
  }

  return (
    <Routes>
      <Route element={<CustomerLayout />}>
        <Route index element={<HomePage />} />
        <Route element={<RequireAuth />}>
          <Route path="account" element={<AccountPage />} />
        </Route>
        <Route path="*" element={<NotFoundPage />} />
      </Route>

      <Route element={<AuthLayout />}>
        <Route element={<GuestOnly />}>
          <Route path="login" element={<LoginPage />} />
          <Route path="register" element={<RegisterPage />} />
        </Route>
        <Route element={<RequireAuth />}>
          <Route path="change-password" element={<ChangePasswordPage />} />
        </Route>
      </Route>

      <Route path="admin" element={<RequireAuth pending={<AdminSessionStatus />} />}>
        <Route element={<RequireRole roles={STAFF_ROLES} denied={<AdminDenied />} />}>
          <Route element={<AdminLayout sections={sections} />}>
            {sections.map(({ path, roles, element }) => (
              <Route key={path} element={<RequireRole roles={roles} />}>
                <Route path={path || undefined} index={!path} element={element} />
              </Route>
            ))}
          </Route>
        </Route>
      </Route>
    </Routes>
  );
}
