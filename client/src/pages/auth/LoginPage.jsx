import { useDispatch, useSelector } from 'react-redux';
import { Link, useLocation } from 'react-router';
import { Form } from '../../components/Form.jsx';
import { FormField } from '../../components/FormField.jsx';
import { login } from '../../features/auth/authSlice.js';
import { checkRequired } from '../../features/auth/validation.js';

const validate = (values) => checkRequired(values, ['email', 'password']);

// After a successful login, GuestOnly moves the user to the right page.
export function LoginPage() {
  const dispatch = useDispatch();
  const { state } = useLocation();
  const expired = useSelector(({ auth }) => auth.endedBy === 'expired');

  return (
    <>
      <h1 className="text-xl font-semibold text-slate-900">Login</h1>
      {expired && <p role="status" className="mt-2 text-sm text-slate-700">Your session has ended. Please log in again.</p>}
      <Form submitLabel="Log in" validate={validate} onSubmit={(values) => dispatch(login(values))}>
        {(errors) => (
          <>
            <FormField label="Email" name="email" type="email" autoComplete="username" error={errors.email} />
            <FormField label="Password" name="password" type="password" autoComplete="current-password" error={errors.password} />
          </>
        )}
      </Form>
      <p className="mt-4 text-sm text-slate-600">
        New here? <Link to="/register" state={state} className="font-medium text-brand-700 underline">Create an account</Link>
      </p>
      <p className="mt-2 text-sm text-slate-500">Staff: if you forgot your password, ask your admin to reset it.</p>
    </>
  );
}
