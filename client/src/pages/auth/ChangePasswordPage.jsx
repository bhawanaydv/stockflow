import { useSelector } from 'react-redux';
import { useLocation, useNavigate } from 'react-router';
import { LogoutButton } from '../../features/auth/LogoutButton.jsx';
import { PasswordForm } from '../../features/auth/PasswordForm.jsx';
import { landingPath } from '../../routes/paths.js';

export function ChangePasswordPage() {
  const user = useSelector((state) => state.auth.user);
  const { state } = useLocation();
  const navigate = useNavigate();

  return (
    <>
      <h1 className="text-xl font-semibold text-slate-900">Change your password</h1>
      <p className="mt-2 text-sm text-slate-600">
        {user.mustChangePassword && 'An admin chose your current password, so please set your own to continue. '}
        This logs you out on all other devices.
      </p>
      <PasswordForm onChanged={() => navigate(landingPath(user, state?.from), { replace: true })} />
      <LogoutButton className="mt-4 mr-2 text-sm font-medium text-slate-700 underline disabled:opacity-60" />
    </>
  );
}
