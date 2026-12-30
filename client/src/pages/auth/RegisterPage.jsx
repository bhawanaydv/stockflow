import { useDispatch } from 'react-redux';
import { Link, useLocation } from 'react-router';
import { Form } from '../../components/Form.jsx';
import { FormField } from '../../components/FormField.jsx';
import { register } from '../../features/auth/authSlice.js';
import { checkNewPassword, checkRequired } from '../../features/auth/validation.js';

const validate = (values) => ({
  ...checkRequired(values, ['name', 'email']),
  ...checkNewPassword(values, 'password'),
});

export function RegisterPage() {
  const dispatch = useDispatch();
  const { state } = useLocation();

  return (
    <>
      <h1 className="text-xl font-semibold text-slate-900">Create an account</h1>
      <Form submitLabel="Create account" validate={validate} onSubmit={(values) => dispatch(register(values))}>
        {(errors) => (
          <>
            <FormField label="Name" name="name" maxLength={100} autoComplete="name" error={errors.name} />
            <FormField label="Email" name="email" type="email" maxLength={254} autoComplete="username" error={errors.email} />
            <FormField label="Phone" name="phone" type="tel" autoComplete="tel" hint="Optional, 10 to 15 digits" error={errors.phone} />
            <FormField label="Password" name="password" type="password" autoComplete="new-password" hint="At least 8 characters" error={errors.password} />
            <FormField label="Confirm password" name="confirmPassword" type="password" autoComplete="new-password" error={errors.confirmPassword} />
          </>
        )}
      </Form>
      <p className="mt-4 text-sm text-slate-600">
        Already registered? <Link to="/login" state={state} className="font-medium text-brand-700 underline">Log in</Link>
      </p>
    </>
  );
}
