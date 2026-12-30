// Quick checks before sending a form. The API repeats them and has the final word.
// Messages continue the label of the input: "Password must have at least 8 characters".

export function checkRequired(values, names) {
  const missing = names.filter((name) => !values[name].trim());
  return Object.fromEntries(missing.map((name) => [name, 'is required']));
}

export function checkNewPassword(values, name) {
  const password = values[name];
  const errors = {};
  if (password.length < 8) errors[name] = 'must have at least 8 characters';
  else if (new TextEncoder().encode(password).length > 72) errors[name] = 'is too long';
  if (values.confirmPassword !== password) errors.confirmPassword = 'does not match';
  return errors;
}
