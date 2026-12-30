import { useDispatch } from 'react-redux';
import { Form } from '../../components/Form.jsx';
import { FormField } from '../../components/FormField.jsx';
import { changePassword } from './authSlice.js';
import { checkNewPassword, checkRequired } from './validation.js';

const validate = (values) => ({
  ...checkRequired(values, ['currentPassword']),
  ...checkNewPassword(values, 'newPassword'),
});

export function PasswordForm({ onChanged }) {
  const dispatch = useDispatch();

  async function handleSubmit(values) {
    await dispatch(changePassword(values));
    onChanged?.();
  }

  return (
    <Form
      submitLabel="Change password"
      validate={validate}
      onSubmit={handleSubmit}
      successMessage="Password changed. Your other devices are logged out."
      resetOnSuccess
    >
      {(errors) => (
        <>
          <FormField label="Current password" name="currentPassword" type="password" autoComplete="current-password" error={errors.currentPassword} />
          <FormField label="New password" name="newPassword" type="password" autoComplete="new-password" hint="At least 8 characters" error={errors.newPassword} />
          <FormField label="Confirm password" name="confirmPassword" type="password" autoComplete="new-password" error={errors.confirmPassword} />
        </>
      )}
    </Form>
  );
}
