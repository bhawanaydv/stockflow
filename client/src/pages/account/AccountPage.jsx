import { useDispatch, useSelector } from 'react-redux';
import { Form } from '../../components/Form.jsx';
import { FormField } from '../../components/FormField.jsx';
import { logout, updateProfile } from '../../features/auth/authSlice.js';
import { PasswordForm } from '../../features/auth/PasswordForm.jsx';
import { ROLE_LABELS } from '../../features/auth/roles.js';
import { checkRequired } from '../../features/auth/validation.js';

const validateProfile = (values) => checkRequired(values, ['name']);

function Section({ title, children }) {
  return (
    <section aria-label={title} className="mt-6 max-w-md rounded-lg border border-slate-200 bg-white p-6">
      <h2 className="text-lg font-semibold text-slate-900">{title}</h2>
      {children}
    </section>
  );
}

export function AccountPage() {
  const dispatch = useDispatch();
  const user = useSelector((state) => state.auth.user);

  return (
    <>
      <h1 className="text-2xl font-bold text-slate-900">My account</h1>
      <p className="mt-2 break-words text-slate-600">{user.email} · {ROLE_LABELS[user.role]}</p>

      <Section title="Profile">
        <Form
          submitLabel="Save"
          validate={validateProfile}
          onSubmit={(values) => dispatch(updateProfile(values))}
          successMessage="Profile saved."
        >
          {(errors) => (
            <>
              <FormField label="Name" name="name" maxLength={100} autoComplete="name" defaultValue={user.name} error={errors.name} />
              <FormField label="Phone" name="phone" type="tel" autoComplete="tel" defaultValue={user.phone ?? ''} hint="Optional, 10 to 15 digits" error={errors.phone} />
            </>
          )}
        </Form>
      </Section>

      <Section title="Password">
        <PasswordForm />
      </Section>

      <Section title="Devices">
        <p className="mt-2 text-sm text-slate-600">
          Use this if you lost a device or used a shared computer. It also logs you out here.
        </p>
        <Form submitLabel="Log out from all devices" onSubmit={() => dispatch(logout({ allDevices: true }))} />
      </Section>
    </>
  );
}
