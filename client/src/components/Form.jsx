import { useEffect, useRef, useState } from 'react';

const NO_ERROR = { message: '', fields: {} };

function formatWait(seconds) {
  const minutes = Math.floor(seconds / 60);
  return `Try again in ${minutes}:${String(seconds % 60).padStart(2, '0')}`;
}

// Counts down to zero after start(seconds). Uses the clock, because timers pause in hidden tabs.
function useCountdown() {
  const [endsAt, setEndsAt] = useState(0);
  const [secondsLeft, setSecondsLeft] = useState(0);

  useEffect(() => {
    if (!endsAt) return undefined;
    const timer = setInterval(() => {
      const left = Math.max(0, Math.ceil((endsAt - Date.now()) / 1000));
      setSecondsLeft(left);
      if (left === 0) setEndsAt(0);
    }, 500);
    return () => clearInterval(timer);
  }, [endsAt]);

  return [secondsLeft, (seconds) => {
    setSecondsLeft(seconds);
    setEndsAt(seconds ? Date.now() + seconds * 1000 : 0);
  }];
}

// Shared behaviour of all forms: checks, errors, waiting, and no double submit.
//   validate(values) returns { inputName: message }, empty if everything is fine
//   onSubmit(values) sends the form and throws ApiError if that fails
//   children(fieldErrors) returns the inputs
// Values are read from the inputs only when submitting, so passwords are not kept in state.
export function Form({ submitLabel, validate, onSubmit, successMessage, resetOnSuccess, children }) {
  const formRef = useRef(null);
  const isSending = useRef(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState(NO_ERROR);
  const [succeeded, setSucceeded] = useState(false);
  const [secondsLeft, startCountdown] = useCountdown();

  useEffect(() => {
    formRef.current.querySelector('[aria-invalid="true"]')?.focus();
  }, [error]);

  async function handleSubmit(event) {
    event.preventDefault();
    if (isSending.current || secondsLeft > 0) return;

    const values = Object.fromEntries(new FormData(formRef.current));
    setSucceeded(false);
    const fields = validate?.(values) ?? {};
    if (Object.keys(fields).length > 0) {
      setError({ message: '', fields });
      return;
    }

    isSending.current = true;
    setSending(true);
    setError(NO_ERROR);
    try {
      await onSubmit(values);
      setSucceeded(true);
      if (resetOnSuccess) formRef.current?.reset();
    } catch (err) {
      setError({ message: err.message, fields: err.fields ?? {} });
      startCountdown(err.retryAfter ?? 0);
    } finally {
      isSending.current = false;
      setSending(false);
    }
  }

  return (
    <form ref={formRef} onSubmit={handleSubmit} noValidate>
      {error.message && (
        <p role="alert" className="mt-4 rounded-md bg-red-50 px-3 py-2 text-sm text-red-800">{error.message}</p>
      )}
      {succeeded && successMessage && (
        <p role="status" className="mt-4 rounded-md bg-brand-50 px-3 py-2 text-sm text-brand-700">{successMessage}</p>
      )}
      {children?.(error.fields)}
      <button
        type="submit"
        disabled={sending || secondsLeft > 0}
        className="mt-6 w-full rounded-md bg-brand-700 px-4 py-2 font-medium text-white hover:bg-brand-600 disabled:opacity-60"
      >
        {sending ? 'Please wait…' : secondsLeft > 0 ? formatWait(secondsLeft) : submitLabel}
      </button>
    </form>
  );
}
